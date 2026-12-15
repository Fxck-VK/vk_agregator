<?php
// Run in a disposable Roundcube container with the packaged plugin mounted.
require '/var/www/html/vendor/autoload.php';
require '/var/www/html/plugins/epifera_attachments/epifera_attachments.php';

function check($ok, $case)
{
    if (!$ok) {
        throw new RuntimeException($case);
    }
}

class rcube_plugin {}
class rcmail
{
    public static $app;
    public $ID = 1;
    public $user;
    public $config;
    public $plugin;
    public $file;
    public $success;
    public $original;
    public $calls = 0;
    public static function get_instance() { return self::$app; }
    public function get_username() { return 'Selected@example.invalid'; }
    public function list_uploaded_files($group) { return [['size' => 1]]; }
    public function get($name) { return '/tmp'; }

    public function deliver_message($message, $from, $to, &$error, &$file, $options, $disconnect)
    {
        ++$this->calls;
        check($message === $this->original && $message->isMultipart(), 'SMTP lost original');
        $nested = $this->plugin->deliverOriginal(['message' => $message]);
        check(empty($nested['abort']), 'recursive delivery');
        $file = $this->file = tempnam('/tmp', 'test-');
        $message->saveMessageBody($file);
        check(str_contains(file_get_contents($file), base64_encode('binary')), 'missing payload');
        $error = $this->success ? null : 'sendingfailed';
        return $this->success;
    }
}

$app = rcmail::$app = new rcmail();
$app->config = $app->user = $app;
$plugin = $app->plugin = new epifera_attachments();
$msg = $app->original = new Mail_mime("\r\n");
$msg->headers(['Subject' => 'fixture', 'From' => 'other@example.invalid']);
$msg->setTXTBody('plain');
$msg->setHTMLBody('<b>plain</b>');
$msg->addAttachment('binary', 'application/octet-stream', 'fixture.bin', false);
$args = ['message' => $msg];
foreach (['', 'other@example.invalid'] as $login) {
    putenv('EPIFERA_TEXT_ONLY_ACCOUNT=' . $login);
    check($plugin->prepareCopy($args) === $args, 'wrong login or From match');
}
putenv('EPIFERA_TEXT_ONLY_ACCOUNT=selected@example.invalid');
foreach ([true, false] as $success) {
    $app->success = $success;
    $copy = $plugin->prepareCopy($args)['message'];
    check(!$copy->isMultipart() && $copy->getTXTBody() === 'plain' && !$copy->getHTMLBody(), 'copy');
    check($copy->headers()['Subject'] === 'fixture', 'lost subject');
    $result = $plugin->deliverOriginal(['message' => $copy, 'from' => 'a', 'mailto' => 'b', 'options' => []]);
    check($result['abort'] && $result['result'] === $success && !$result['body_file'], 'SMTP result');
    check((bool) $result['error'] !== $success && !file_exists($app->file), 'error or cleanup');
}
check($app->calls === 2, 'duplicate delivery');
$exact = $plugin->limitUpload(['group' => 'compose', 'size' => 104857599]);
$over = $plugin->limitUpload(['group' => 'compose', 'size' => 104857600]);
check(empty($exact['abort']) && $over['abort'] && !$over['status'], 'combined size');
echo "Attachment policy OK\n";
