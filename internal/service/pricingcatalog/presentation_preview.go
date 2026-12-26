package pricingcatalog

import (
	"math"
	"math/big"

	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/economycatalog"
)

// PresentationPreviewPrices are estimates for a bounded presentation pipeline and
// optionally one 1K cover. They do not admit or authorize a provider route.
type PresentationPreviewPrices struct {
	TextOnly  int64 `json:"textOnly"`
	WithCover int64 `json:"withCover"`
}

// PresentationPreferredTextModelID also anchors the local estimate to the
// model preferred by the DEV quote. Runtime admission remains authoritative.
const (
	PresentationPreferredTextModelID = "gpt_6_luna"
	PresentationScriptModelID        = "deepseek_v4_1_flash"
	PresentationFromChat             = 2
	PresentationFromEditor           = 3
)

// A chat turn already paid for the brief. The editor needs all three calls.
// Aggregate the provider floors before rounding, without adding retail markups.
func PresentationBundle(luna, script PricingSnapshot, stages int) (PricingSnapshot, error) {
	if stages != PresentationFromChat && stages != PresentationFromEditor ||
		!luna.Valid() || !script.Valid() || luna.PresentationStages != 0 || script.PresentationStages != 0 ||
		luna.Key.TextModelID != PresentationPreferredTextModelID || script.Key.TextModelID != PresentationScriptModelID ||
		luna.Floor.Unit != FloorUnitUSDMicros || script.Floor.Unit != luna.Floor.Unit || script.UnitConversion != luna.UnitConversion ||
		script.TextInputTokenCap != luna.TextInputTokenCap || script.TextOutputTokenCap != luna.TextOutputTokenCap ||
		luna.Floor.Amount > (math.MaxInt64-script.Floor.Amount)/int64(stages-1) {
		return PricingSnapshot{}, ErrInvalidSnapshot
	}
	luna.PresentationStages = stages
	luna.PresentationScriptModelID = script.Key.TextModelID
	luna.PresentationScriptFloor = script.Floor.Amount
	luna.Floor.Amount = luna.Floor.Amount*int64(stages-1) + script.Floor.Amount
	luna.FloorAmountCap = luna.Floor.Amount
	luna.Version = max(luna.Version, script.Version)
	minimum, err := presentationRetail(luna)
	if err != nil {
		return PricingSnapshot{}, err
	}
	price := max(minimum, luna.InternalCredits, script.InternalCredits)
	luna.InternalCredits, luna.InternalCreditCap, luna.DefaultDisplayCredits = price, price, price
	luna.Multiplier = exactRetailMultiplier(luna.Floor.Amount, luna.UnitConversion, price)
	luna.EconomicBasis = "cost_plus"
	if !luna.Valid() {
		return PricingSnapshot{}, ErrInvalidSnapshot
	}
	return luna, nil
}

func (s PricingSnapshot) validPresentationBundle() bool {
	if s.PresentationStages == 0 {
		return s.PresentationScriptModelID == "" && s.PresentationScriptFloor == 0
	}
	return (s.PresentationStages == PresentationFromChat || s.PresentationStages == PresentationFromEditor) &&
		s.Key.Operation == domain.OperationTextGenerate && s.Key.TextModelID == PresentationPreferredTextModelID &&
		s.PresentationScriptModelID == PresentationScriptModelID && s.Floor.Unit == FloorUnitUSDMicros &&
		s.PresentationScriptFloor > 0 && s.PresentationScriptFloor < s.Floor.Amount && s.FloorAmountCap == s.Floor.Amount &&
		s.InternalCreditCap == s.InternalCredits && (s.Floor.Amount-s.PresentationScriptFloor)%int64(s.PresentationStages-1) == 0
}

// PresentationTextSnapshot retains the admitted model, token caps and floor.
// Its minimum retail price applies only to newly created presentation Jobs.
func PresentationTextSnapshot(snapshot PricingSnapshot) (PricingSnapshot, error) {
	if !snapshot.Valid() || snapshot.Key.Operation != domain.OperationTextGenerate || snapshot.Key.TextModelID == "" {
		return PricingSnapshot{}, ErrInvalidSnapshot
	}
	minimum, err := presentationRetail(snapshot)
	if err != nil {
		return PricingSnapshot{}, err
	}
	if snapshot.InternalCredits >= minimum {
		return snapshot, nil
	}
	snapshot.InternalCredits = minimum
	snapshot.InternalCreditCap = minimum
	snapshot.DefaultDisplayCredits = minimum
	snapshot.Multiplier = exactRetailMultiplier(snapshot.Floor.Amount, snapshot.UnitConversion, minimum)
	snapshot.EconomicBasis = "cost_plus"
	if !snapshot.Valid() {
		return PricingSnapshot{}, ErrInvalidSnapshot
	}
	return snapshot, nil
}

func PresentationPreviewQuote() (PresentationPreviewPrices, error) {
	text, err := TextCandidateQuote(PresentationPreferredTextModelID)
	if err != nil {
		return PresentationPreviewPrices{}, err
	}
	script, err := TextCandidateQuote(PresentationScriptModelID)
	if err != nil {
		return PresentationPreviewPrices{}, err
	}
	text, err = PresentationBundle(text, script, PresentationFromEditor)
	if err != nil {
		return PresentationPreviewPrices{}, err
	}
	catalog, err := defaultEconomicCatalog()
	if err != nil {
		return PresentationPreviewPrices{}, err
	}
	cover, err := catalog.Snapshot(ProductKey{
		Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage,
		ImageModelID: PublicImageGPTImage2, Quality: ImageQuality1K,
	})
	if err != nil {
		return PresentationPreviewPrices{}, err
	}
	textOnly, err := presentationRetail(text)
	if err != nil {
		return PresentationPreviewPrices{}, err
	}
	withCover, err := presentationRetail(text, cover)
	if err != nil {
		return PresentationPreviewPrices{}, err
	}
	return PresentationPreviewPrices{TextOnly: textOnly, WithCover: withCover}, nil
}

func presentationRetail(items ...PricingSnapshot) (int64, error) {
	var cost big.Rat
	for _, item := range items {
		if !item.Floor.Valid() || !item.UnitConversion.Valid() {
			return 0, ErrInvalidSnapshot
		}
		amount := new(big.Int).Mul(big.NewInt(item.Floor.Amount), big.NewInt(item.UnitConversion.InternalCreditUnits))
		divisor := new(big.Int).Mul(big.NewInt(item.UnitConversion.FloorUnits), big.NewInt(MinorUnitsPerCredit))
		cost.Add(&cost, new(big.Rat).SetFrac(amount, divisor))
	}
	if cost.Sign() <= 0 {
		return 0, ErrCreditCalculation
	}
	starPrice := economycatalog.CheapestPaidStarKopecks()
	nominal := big.NewRat(economycatalog.StarNominalKopecks, 1)
	if starPrice.Cmp(nominal) > 0 {
		starPrice = nominal
	}
	// Round the combined floor once. The cheapest paid star must bring in
	// at least three times the cost at the project's nominal conversion.
	const step = 5
	markedUp := new(big.Rat).Mul(&cost, nominal)
	markedUp.Mul(markedUp, big.NewRat(DefaultMultiplierNumerator, DefaultMultiplierDenominator))
	markedUp.Quo(markedUp, starPrice)
	markedUp.Quo(markedUp, big.NewRat(step, 1))
	steps, remainder := new(big.Int), new(big.Int)
	steps.QuoRem(markedUp.Num(), markedUp.Denom(), remainder)
	if remainder.Sign() != 0 {
		steps.Add(steps, big.NewInt(1))
	}
	price := steps.Mul(steps, big.NewInt(step))
	if !price.IsInt64() || price.Sign() <= 0 {
		return 0, ErrCreditCalculation
	}
	return price.Int64(), nil
}
