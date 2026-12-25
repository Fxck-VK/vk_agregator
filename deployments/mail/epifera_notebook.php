<?php

// Only Roundcube dispatches this action, after login and request verification.
final class epifera_notebook extends rcube_plugin
{
    public $task = 'mail';

    public function init()
    {
        $this->register_action('plugin.epifera_notebook', [$this, 'preview']);
    }

    public function preview()
    {
        $app = rcmail::get_instance();
        if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !$app->user->ID
            || !($app->output instanceof rcmail_output_json) || !$app->check_request()) {
            $app->output->raise_error(403, 'Invalid request');
            return;
        }

        header('Cache-Control: private, no-store');
        try {
            $result = $this->latest($app);
        } catch (Throwable $e) {
            // Do not log the envelope, message text or IMAP diagnostics.
            $result = ['status' => 'error'];
        }
        $app->output->command('plugin.epifera_notebook', $result);
        $app->output->send();
    }

    private function latest(rcmail $app): array
    {
        $imap = $app->get_storage();
        // The last IMAP sequence number follows arrival order, independent of
        // the current sort, folder, filters, threads or a forged Date header.
        $uid = $imap->search_once('INBOX', 'UNDELETED *')->max();
        if (!$uid) {
            // The final message can be marked deleted but not yet expunged.
            $uid = $imap->search_once('INBOX', 'UNDELETED')->max();
            if (!$uid) {
                return ['status' => $imap->get_error_code() ? 'error' : 'empty'];
            }
        }

        $message = new rcube_message((string) $uid, 'INBOX');
        if (!$message->headers) {
            return ['status' => 'error'];
        }

        // Fetch only a bounded inline text part via IMAP PEEK. Never invoke
        // the show/preview action, which can mark mail seen or send a receipt.
        $text = '';
        $part = null;
        if (($message->has_text_part($part) || $message->has_html_part(false, $part))
            && !$part->filename && $part->disposition !== 'attachment'
            && preg_match('/^\d+(?:\.\d+)*$/D', $part->mime_id)) {
            $text = (string) $imap->get_message_part($uid, $part->mime_id, $part, null, null, false, 32768);
            if ($part->mimetype === 'text/html') {
                $text = (new rcube_html2text($text))->get_text();
            }
        }
        $text = trim(mb_scrub($text, 'UTF-8'));

        return [
            'status' => 'ok',
            'uid' => (int) $uid,
            'sender' => mb_substr((string) ($message->sender['string'] ?? ''), 0, 200),
            'subject' => mb_substr((string) $message->subject, 0, 240),
            'date' => $app->format_date($message->headers->date),
            'text' => mb_strlen($text) > 1600 ? mb_substr($text, 0, 1599) . '…' : $text,
        ];
    }
}
