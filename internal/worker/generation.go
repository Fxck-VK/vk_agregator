package worker

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"go.opentelemetry.io/otel/attribute"

	redisqueue "vk-ai-aggregator/internal/adapter/queue/redis"
	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/platform/queue"
	"vk-ai-aggregator/internal/platform/tracing"
)

// GenerationWorker handles text/image/video generation tasks: it submits the
// job to a provider, persists the provider task, then either finishes the job
// (synchronous providers) or hands it to the poll worker (asynchronous ones).
// The same struct serves every modality; the queue/stream it consumes from
// decides which jobs it sees.
type GenerationWorker struct {
	processor
}

// NewGenerationWorker builds a GenerationWorker from shared dependencies.
func NewGenerationWorker(d Deps) *GenerationWorker {
	return &GenerationWorker{processor: newProcessor(d)}
}

// Process advances one job task. Returning nil means the task is fully handled
// and may be acknowledged; returning an error leaves it pending so it is
// retried/recovered (retry safety). It is idempotent: re-delivery of an
// already-submitted job resumes from its provider task instead of re-submitting.
func (g *GenerationWorker) Process(ctx context.Context, task queue.Task) error {
	job, err := g.jobs.GetByID(ctx, task.JobID)
	if errors.Is(err, domain.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if isDone(job.Status) {
		return nil
	}
	if !generationProcessStatus(job.Status) {
		// A queue entry is not authority to run a job. In particular, prepared
		// account-native jobs have not reserved credits or been activated yet.
		// Acknowledge stale or misrouted tasks without touching provider, stream,
		// status, or billing-related state.
		return nil
	}

	// Recovery / idempotency: if a provider task is already in flight, do not
	// submit again; resume by polling it.
	if active, err := g.activeTask(ctx, job.ID); err != nil {
		return err
	} else if active != nil {
		if unresolvedPaidSubmitIntent(active) {
			return g.resumePaidSubmit(ctx, job, active, task)
		}
		if job.Status == domain.JobStatusDispatchingProvider {
			if err := g.setStatus(ctx, job, domain.JobStatusProviderSubmitted, "", ""); err != nil {
				return err
			}
		}
		if res, ok := durableProviderTaskResultForJob(active, job); ok {
			return g.applyResult(ctx, job, active, res, task)
		}
		provider, perr := g.providers.ForName(active.Provider)
		if perr != nil {
			return perr
		}
		return g.pollOnce(ctx, job, active, provider, task)
	}

	if err := g.toDispatching(ctx, job); err != nil {
		return err
	}

	attempt, err := g.attemptCount(ctx, job.ID)
	if err != nil {
		return err
	}
	attempt++

	req, err := g.buildRequest(ctx, job, attempt)
	if err != nil {
		if class, msg, ok := deterministicRequestFailure(err); ok {
			return g.handleFailure(ctx, job, task, class, msg)
		}
		return err
	}
	provider, err := g.providers.ForRequest(ctx, req)
	if err != nil {
		class := domain.ProviderErrUnsupportedCapab
		return g.handleFailure(ctx, job, task, class, safeProviderFailureMessage(class))
	}
	var intent *domain.ProviderTask
	if durablePaidSubmitRoute(provider.Name(), req.ModelCode) {
		req.Provider = provider.Name()
		intent, err = g.claimPaidSubmit(ctx, &req)
		if err != nil {
			return err
		}
	}
	callCtx, cancel := g.providerCallContext(ctx)
	submitCtx, submitSpan := tracing.Start(callCtx, "provider.submit",
		attribute.String("job.id", job.ID.String()),
		attribute.String("provider", string(provider.Name())),
		attribute.String("operation", string(job.OperationType)),
		tracing.CorrelationAttr(job.CorrelationID),
	)
	var submitted domain.ProviderTask
	if job.IsWebPresentation() && intent != nil && req.Provider == domain.ProviderAPIMart {
		submitted, err = g.submitPresentation(submitCtx, job, provider, req)
	} else {
		submitted, err = provider.Submit(submitCtx, req)
	}
	if err != nil {
		class := classOf(err)
		tracing.RecordError(submitSpan, err)
		submitSpan.End()
		cancel()
		if intent != nil {
			return g.failPaidSubmit(ctx, job, intent, task, class)
		}
		return g.handleFailure(ctx, job, task, class, safeProviderFailureMessage(class))
	}
	submitSpan.End()
	cancel()

	if submitted.ImmediateResult != nil {
		if intent == nil || (job.Modality != domain.ModalityText && job.OperationType != domain.OperationAudioTTS) || submitted.ImmediateResult.Status != domain.ProviderTaskSucceeded {
			return errors.New("worker: unexpected synchronous result")
		}
		// Save private text before the terminal provider checkpoint. A restart can
		// finish from artifact IDs even if the checkpoint write is interrupted.
		if err := g.saveSynchronousResult(ctx, job, *submitted.ImmediateResult); err != nil {
			return g.failPaidSubmit(ctx, job, intent, task, outputArtifactFailureClass(err))
		}
	}
	taskProvider := provider.Name()
	if submitted.Provider != "" {
		taskProvider = submitted.Provider
	}
	var pt *domain.ProviderTask
	if intent != nil {
		pt, err = g.completePaidSubmit(ctx, intent, submitted)
	} else {
		pt, err = g.persistTask(ctx, job, taskProvider, submitted, req, attempt)
	}
	if err != nil {
		return err
	}
	if err := g.setStatus(ctx, job, domain.JobStatusProviderSubmitted, "", ""); err != nil {
		return err
	}
	if submitted.ImmediateResult != nil {
		return g.applyResult(ctx, job, pt, *submitted.ImmediateResult, task)
	}
	if shouldDeferInitialPoll(job, taskProvider, pt) {
		return g.streams.PublishTo(ctx, redisqueue.StreamProviderPoll, taskOf(job))
	}
	return g.pollOnce(ctx, job, pt, provider, task)
}

// generationProcessStatus lists the states that may safely resume work in the
// generation worker. The provider lifecycle states are needed to recover a
// crash after submit/poll but before the follow-up stream task is published.
func generationProcessStatus(status domain.JobStatus) bool {
	switch status {
	case domain.JobStatusQueued,
		domain.JobStatusDispatchingProvider,
		domain.JobStatusProviderSubmitted,
		domain.JobStatusProviderPending,
		domain.JobStatusProviderProcessing,
		domain.JobStatusProviderSucceeded,
		domain.JobStatusPostprocessing:
		return true
	default:
		return false
	}
}

func shouldDeferInitialPoll(job *domain.Job, provider domain.ProviderName, pt *domain.ProviderTask) bool {
	if job == nil || pt == nil || pt.Status.IsTerminal() || !isAsyncMediaJob(job) {
		return false
	}
	return isAsyncMediaProvider(provider)
}

func isAsyncMediaJob(job *domain.Job) bool {
	if job == nil {
		return false
	}
	return job.Modality == domain.ModalityImage || job.Modality == domain.ModalityVideo || job.Modality == domain.ModalityAudio
}

func isAsyncMediaProvider(provider domain.ProviderName) bool {
	switch provider {
	case domain.ProviderAPIMart, domain.ProviderPoYo, domain.ProviderRunway:
		return true
	default:
		return false
	}
}

// toDispatching moves a queued job into dispatching_provider, tolerating a job
// that is already there after a crash mid-dispatch.
func (g *GenerationWorker) toDispatching(ctx context.Context, job *domain.Job) error {
	if job.Status == domain.JobStatusDispatchingProvider {
		return nil
	}
	return g.setStatus(ctx, job, domain.JobStatusDispatchingProvider, "", "")
}

// persistTask records the submitted provider task, reconciling with an existing
// row if a concurrent attempt already created it (idempotency key conflict).
func (g *GenerationWorker) persistTask(ctx context.Context, job *domain.Job, provider domain.ProviderName, submitted domain.ProviderTask, req domain.ProviderRequest, attempt int) (*domain.ProviderTask, error) {
	now := time.Now()
	modelCode := submitted.ModelCode
	if modelCode == "" {
		modelCode = req.ModelCode
	}
	pt := &domain.ProviderTask{
		ID:             uuid.New(),
		JobID:          job.ID,
		Provider:       provider,
		ModelCode:      modelCode,
		ExternalID:     submitted.ExternalID,
		AttemptNo:      attempt,
		Status:         submitted.Status,
		Request:        domain.DurableProviderTaskRequestJSON(),
		Result:         domain.DurableProviderTaskResultJSONFromRaw(submitted.Result, submitted.Status, submitted.ErrorClass),
		ErrorClass:     submitted.ErrorClass,
		IdempotencyKey: req.IdempotencyKey,
		SubmittedAt:    &now,
		CompletedAt:    submitted.CompletedAt,
		CreatedAt:      now,
		UpdatedAt:      now,
	}
	if submitted.SubmittedAt != nil {
		pt.SubmittedAt = submitted.SubmittedAt
	}
	if pt.Status == "" {
		pt.Status = domain.ProviderTaskPending
	}
	err := g.tasks.Create(ctx, pt)
	if errors.Is(err, domain.ErrConflict) {
		// Another attempt already created the task; reconcile by external id.
		if existing, gerr := g.tasks.GetByExternalID(ctx, provider, submitted.ExternalID); gerr == nil {
			return existing, nil
		}
		return nil, err
	}
	if err != nil {
		return nil, err
	}
	return pt, nil
}
