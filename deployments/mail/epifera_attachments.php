<?php

// Roundcube 1.7: keep the complete MIME object request-local, never in the session.
final class epifera_attachments extends rcube_plugin
{
    public $task = 'mail';
    private const LIMIT = 100 * 1024 * 1024;
    private const WIRE_SPACE = 141 * 1024 * 1024;
    private $streamLock;
    private ?Mail_mime $copy = null;
    private ?Mail_mime $original = null;

    public function init()
    {
        $this->add_hook('attachment_upload', [$this, 'limitUpload']);
        $this->add_hook('message_ready', [$this, 'prepareCopy']);
        $this->add_hook('message_before_send', [$this, 'deliverOriginal']);
    }

    public function limitUpload(array $args): array
    {
        if (empty($args['group']) || !empty($args['abort'])) {
            return $args;
        }

        $app = rcmail::get_instance();
        $files = $app->list_uploaded_files($args['group']);
        $tooLarge = $args['size'] + array_sum(array_column($files, 'size')) > self::LIMIT;
        if ($tooLarge || disk_free_space($app->config->get('temp_dir')) < self::WIRE_SPACE) {
            // Some installations load filesystem_attachments before this hook.
            if (!empty($args['status']) && !empty($args['path'])) {
                $app->plugins->exec_hook('attachment_delete', $args);
            }
            $args['status'] = false;
            $args['abort'] = $args['break'] = true;
            $args['error'] = $tooLarge
                ? 'Общий размер вложений не должен превышать 100 МБ.'
                : 'Сейчас недостаточно временной памяти. Попробуйте загрузить файл позже.';
        }

        return $args;
    }

    public function prepareCopy(array $args): array
    {
        $app = rcmail::get_instance();
        $account = trim((string) getenv('EPIFERA_TEXT_ONLY_ACCOUNT'));
        $message = $args['message'];
        // Mail_mime streams large bodies to tmpfs and does not check every fwrite.
        // Serialize encoding through the end of SMTP/APPEND, including other accounts.
        if ($message->getParam('delay_file_io')) {
            $dir = $app->config->get('temp_dir');
            $this->streamLock = fopen($dir, 'r');
            if (!$this->streamLock || !flock($this->streamLock, LOCK_EX | LOCK_NB)
                || disk_free_space($dir) < self::WIRE_SPACE) {
                $app->output->show_message('Временная память занята. Повторите попытку позже.', 'error');
                $app->output->command('auto_save_start');
                $app->output->send('iframe');
            }
        }

        if ($account === '' || !$app->user->ID
            || strcasecmp((string) $app->user->get_username(), $account) !== 0
            || (!$message->isMultipart() && !$message->getHTMLBody())) {
            return $args;
        }

        // Roundcube has already generated the plain alternative for HTML mail.
        // Build a fresh MIME tree, excluding all files, inline images and boundaries.
        $copy = new Mail_mime("\r\n");
        foreach (['text_encoding', 'text_charset', 'head_encoding', 'head_charset'] as $name) {
            $copy->setParam($name, $message->getParam($name));
        }
        $copy->setTXTBody((string) $message->getTXTBody());
        $copy->headers($message->headers(null, false, true));
        $this->original = $message;
        $args['message'] = $this->copy = $copy;

        return $args;
    }

    public function deliverOriginal(array $args): array
    {
        if (!$this->original || $args['message'] !== $this->copy || !empty($args['abort'])) {
            return $args;
        }

        // The outer sendmail instance reuses SMTP's body_file for IMAP APPEND.
        // Isolate that out-parameter so even streamed attachments cannot reach Sent.
        $message = $this->original;
        $this->original = $this->copy = null;
        $file = $error = null;
        try {
            $sent = rcmail::get_instance()->deliver_message(
                $message, $args['from'], $args['mailto'], $error, $file, $args['options'], true
            );
        } finally {
            if ($file && is_file($file)) {
                unlink($file);
            }
        }

        return ['abort' => true, 'break' => true, 'result' => $sent, 'error' => $error, 'body_file' => null];
    }
}
