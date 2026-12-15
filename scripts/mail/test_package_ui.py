import importlib.util
import json
from pathlib import Path
import posixpath
import re
import tarfile
import tempfile
import unittest
import xml.etree.ElementTree as ET


MODULE_PATH = Path(__file__).with_name('package_ui.py')


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.assertTrue(MODULE_PATH.is_file(), 'Mail UI packager has not been implemented')
        spec = importlib.util.spec_from_file_location('mail_package_ui', MODULE_PATH)
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.write('deployments/mail/skins/epifera/meta.json', '{"extends":"elastic"}')
        self.write('deployments/mail/skins/epifera/styles/epifera.css', 'body { color: red; }')
        self.write('deployments/mail/skins/epifera/templates/includes/layout.html', '__EPIFERA_UI_REVISION__')
        self.write('deployments/mail/roundcube.config.php', '<?php // __EPIFERA_UI_REVISION__')
        self.write('deployments/mail/compose.webmail.yaml', 'services: {}')
        self.write('deployments/mail/epifera_notebook.php', '<?php // test plugin')
        self.write('deployments/mail/epifera_attachments.php', '<?php // attachment policy')
        self.write('web/platform/branding/brand.json', json.dumps({
            'name': 'Example Brand', 'logoPath': '/assets/mark.svg',
            'icons': {'shortcut': '/assets/icon.png'},
        }))
        self.write('web/platform/public/assets/mark.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')
        self.write('web/platform/public/assets/icon.png', 'test image')
        self.revision = 'a' * 40

    def write(self, name, content):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')
        return path

    def build(self):
        out = self.root / 'out/ui.tar.gz'
        self.module.build_package(self.root, out, self.revision)
        return out

    def test_package_uses_shared_brand_and_omits_runtime_credentials(self):
        self.write('deployments/mail/webmail.env', 'PRIVATE=must-not-ship')
        self.write('deployments/mail/data/mail/private.txt', 'private message')
        archive = self.build()
        with tarfile.open(archive) as bundle:
            names = bundle.getnames()
            self.assertNotIn('webmail.env', names)
            self.assertFalse(any('private' in name for name in names))
            brand = json.load(bundle.extractfile('config/brand.json'))
            self.assertEqual(brand['name'], 'Example Brand')
            self.assertIn(self.revision.encode(), bundle.extractfile('skin/templates/includes/layout.html').read())
            self.assertEqual(json.load(bundle.extractfile('release.json'))['revision'], self.revision)
            self.assertIn('skin/images/brand.svg', names)
            self.assertIn('skin/images/favicon.png', names)
        self.assertEqual(archive.read_bytes(), self.build().read_bytes())

    def test_shipped_skin_references_resolve_after_packaging(self):
        archive = self.root / 'mail-ui.tar.gz'
        self.module.build_package(MODULE_PATH.resolve().parents[2], archive, self.revision)
        with tarfile.open(archive) as bundle:
            layout = bundle.extractfile('skin/templates/includes/layout.html').read().decode()
            for asset in ('styles/epifera.css', 'epifera.js'):
                self.assertIn(f'skins/epifera/{asset}?v={self.revision}', layout)
                self.assertIn('skin/' + asset, bundle.getnames())
            css = bundle.extractfile('skin/styles/epifera.css').read().decode()
            images = set()
            for url in re.findall(r'url\("([^"]+)"\)', css):
                path, _, query = url.partition('?')
                self.assertEqual(query, 'v=' + self.revision)
                name = posixpath.normpath(posixpath.join('skin/styles', path))
                self.assertIn(name, bundle.getnames())
                if name.endswith('.svg'):
                    ET.parse(bundle.extractfile(name))
                    images.add(name)
            self.assertTrue({'skin/images/epifera.svg', 'skin/images/actions.svg'} <= images)

    def test_plain_compose_toolbar_has_its_own_row_in_packaged_skin(self):
        archive = self.root / 'compose.tar.gz'
        self.module.build_package(MODULE_PATH.resolve().parents[2], archive, self.revision)
        with tarfile.open(archive) as bundle:
            css = bundle.extractfile('skin/styles/epifera.css').read().decode()
        # Elastic overlays the toolbar on the textarea unless the skin moves it into flow.
        pair = r'#composebody\s*\+\s*\.editor-toolbar'
        self.assertRegex(css, rf':has\(>\s*{pair}\)\s*\{{[^}}]*display:\s*flex;[^}}]*flex-direction:\s*column;')
        self.assertRegex(css, rf'{pair}\s*\{{[^}}]*position:\s*static;[^}}]*order:\s*-1;')

    def test_office_assets_are_optional_versioned_and_lightweight(self):
        archive = self.root / 'office.tar.gz'
        self.module.build_package(MODULE_PATH.resolve().parents[2], archive, self.revision)
        with tarfile.open(archive) as bundle:
            layout = bundle.extractfile('skin/templates/includes/layout.html').read().decode()
            bootstrap = bundle.extractfile('skin/epifera.js').read().decode()
            for path in ('office.js', 'styles/office.css'):
                self.assertNotIn(path, layout)
                self.assertIn(f'{path}?v={self.revision}', bootstrap)
                self.assertNotIn(self.module.TOKEN, bundle.extractfile('skin/' + path).read())
            script = bundle.extractfile('skin/office.js').read().decode()
            css = bundle.extractfile('skin/styles/office.css').read().decode()
            self.assertIn(f'office.webp?v={self.revision}', css)
            self.assertNotIn('skyline.webp', css)
            for image in ('office.webp', 'skyline.webp'):
                self.assertIn(image, script)
                data = bundle.extractfile('skin/images/' + image).read()
                self.assertEqual(data[:4] + data[8:12], b'RIFFWEBP')
                self.assertLess(len(data), 350 * 1024)

    def test_notebook_is_a_separate_read_only_roundcube_plugin(self):
        archive = self.root / 'notebook.tar.gz'
        self.module.build_package(MODULE_PATH.resolve().parents[2], archive, self.revision)
        with tarfile.open(archive) as bundle:
            plugin = 'plugins/epifera_notebook/epifera_notebook.php'
            self.assertEqual([p for p in bundle.getnames() if p.startswith('plugins/')],
                             ['plugins/epifera_attachments/epifera_attachments.php', plugin])
            self.assertIn(b'/plugins/epifera_notebook:/var/www/html/plugins/epifera_notebook:ro',
                          bundle.extractfile('compose.webmail.yaml').read())
            self.assertIn(b"'epifera_notebook'", bundle.extractfile('config/epifera.inc.php').read())
            self.assertFalse(any(p.endswith('.php') and p.startswith('skin/') for p in bundle.getnames()))
            action = b'plugin.epifera_notebook'
            self.assertIn(action, bundle.extractfile(plugin).read())
            self.assertIn(action, bundle.extractfile('skin/office.js').read())
            self.assertNotIn(action, bundle.extractfile('skin/epifera.js').read())

    def test_large_uploads_have_matching_transport_limits_and_volatile_storage(self):
        source = MODULE_PATH.resolve().parents[2] / 'deployments/mail'
        expected = {
            'compose.yaml': ["POSTFIX_MESSAGE_SIZE_LIMIT: '146800640'", 'ROUNDCUBEMAIL_UPLOAD_MAX_FILESIZE: 100M',
                             'tmpfs:', '/tmp:rw,noexec,nosuid,nodev,size=352m', 'memswap_limit: 512m'],
            'php-mail.ini': ['upload_max_filesize=100M', 'post_max_size=110M', 'upload_tmp_dir=/tmp'],
            'nginx-mail.conf': ['client_max_body_size 110m;', 'proxy_request_buffering off;'],
            'rspamd-options.inc': ['max_message = 146800640;'],
            'postfix-master.cf': ['smtpd/pass/message_size_limit=26214400'],
            'roundcube.config.php': ["['max_message_size'] = '140M'", "['plugins'][] = 'epifera_attachments'"],
            'compose.webmail.yaml': ['/plugins/epifera_attachments:/var/www/html/plugins/epifera_attachments:ro'],
        }
        for name, entries in expected.items():
            contents = (source / name).read_text(encoding='utf-8')
            for entry in entries:
                self.assertIn(entry, contents, name)

    def test_rejects_brand_path_escape(self):
        self.write('web/platform/branding/brand.json', json.dumps({
            'name': 'Bad', 'logoPath': '/../private.svg',
            'icons': {'shortcut': '/assets/icon.png'},
        }))
        with self.assertRaises(ValueError):
            self.build()

    def test_rejects_private_files_inside_skin(self):
        self.write('deployments/mail/skins/epifera/account.pem', 'PRIVATE KEY')
        with self.assertRaises(ValueError):
            self.build()

    def test_rejects_symlinked_theme_assets(self):
        target = self.write('outside.css', 'private')
        link = self.root / 'deployments/mail/skins/epifera/styles/external.css'
        try:
            link.symlink_to(target)
        except OSError:
            self.skipTest('Symlink creation not available; Linux CI covers this case')
        with self.assertRaises(ValueError):
            self.build()


if __name__ == '__main__':
    unittest.main()
