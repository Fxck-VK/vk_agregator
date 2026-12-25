import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// These checks deliberately recognize this repository's literal declarations,
// not arbitrary YAML/Bash. A structural change must update the contract/tests.
function job(source, id) {
  const start = source.indexOf(`\n  ${id}:`);
  assert(start >= 0, `Missing workflow job: ${id}`);
  const rest = source.slice(start + 1);
  const end = rest.slice(1).search(/\n  [a-zA-Z0-9_-]+:/);
  return end < 0 ? rest : rest.slice(0, end + 1);
}
const inventory = values => [...new Set(values)].sort();
function matrix(source, expected, label) {
  const entries = [...source.matchAll(/^\s+- service: ([a-z0-9-]+)\s*\r?\n\s+dockerfile: (Dockerfile\.[a-z0-9-]+)/gm)];
  assert.equal(entries.length, expected.length, `${label} inventory must list every image once`);
  assert.equal([...source.matchAll(/^\s+- service:/gm)].length, entries.length, `${label} mapping must be literal`);
  assert.deepEqual(inventory(entries.map(m => m[1])), expected, `${label} inventory differs from Dockerfiles`);
  for (const [, service, dockerfile] of entries) assert.equal(dockerfile, `Dockerfile.${service}`, `${label} image/Dockerfile mapping differs`);
}
export function validateReleaseContract(read, dockerfiles) {
  const services = inventory(dockerfiles.map(p => p.replace(/^Dockerfile\./, '')));
  assert(services.length > 0, 'Release image inventory is empty');
  const goVersion = read('go.mod').match(/^go (\d+\.\d+\.\d+)\s*$/m)?.[1];
  const versionParts = goVersion?.split('.').map(Number);
  const [major, minor, patch] = versionParts ?? [];
  assert(major > 1 || major === 1 && (minor > 27 || minor === 27 && patch >= 5 || minor === 26 && patch >= 12),
    'go.mod must require a patched Go toolchain (1.26.12 or 1.27.5 minimum for GO-2026-7052)');
  const netVersion = read('go.mod').match(/^\s*golang\.org\/x\/net v(\d+)\.(\d+)\.\d+(?:\s|$)/m);
  assert(netVersion && (Number(netVersion[1]) > 0 || Number(netVersion[2]) >= 64),
    'go.mod must pin patched x/net v0.64.0 or newer for GO-2026-7052');
  const compressVersion = read('go.mod').match(/^\s*github\.com\/klauspost\/compress v(\d+)\.(\d+)\.(\d+)(?:\s|$)/m);
  assert(compressVersion && (Number(compressVersion[1]) > 1 || Number(compressVersion[1]) === 1
    && (Number(compressVersion[2]) > 20 || Number(compressVersion[2]) === 20 && Number(compressVersion[3]) >= 2)),
    'go.mod must pin patched klauspost/compress v1.20.2 or newer for CVE-2026-116591');
  for (const path of dockerfiles.filter(path => path !== 'Dockerfile.platform')) {
    const version = goVersion.replaceAll('.', '\\.');
    assert.match(read(path), new RegExp(`^FROM golang:${version}-alpine@sha256:[a-f0-9]{64}\\s`, 'm'),
      `${path} must pin the same patched Go toolchain as go.mod`);
  }
  for (const path of ['Dockerfile.api', 'Dockerfile.worker']) {
    const runtimeStage = read(path).split(/^FROM\s+/m).at(-1);
    assert.match(runtimeStage, /^RUN apk add --no-cache [^\r\n]*'libexpat>=2\.10\.0-r0'/m,
      `${path} must install patched libexpat in its final runtime stage`);
  }
  for (const path of dockerfiles) {
    const runtimeStage = read(path).split(/^FROM\s+/m).at(-1);
    const busyboxRevision = path === 'Dockerfile.platform' ? 35 : path === 'Dockerfile.backup' ? 34 : 24;
    for (const pkg of ['busybox', 'busybox-binsh', 'ssl_client']) {
      const constraint = `'${pkg}>=1\\.37\\.0-r${busyboxRevision}'`;
      assert.match(runtimeStage, new RegExp(`^RUN apk add --no-cache [^\\r\\n]*${constraint}`, 'm'),
        `${path} must install patched BusyBox packages for CVE-2026-124747 and CVE-2026-38754`);
    }
    const fixed = path === 'Dockerfile.platform' ? '1.2.6-r3' : path === 'Dockerfile.backup' ? '1.2.5-r24' : '1.2.5-r13';
    for (const pkg of ['musl', 'musl-utils']) {
      const constraint = `'${pkg}>=${fixed.replaceAll('.', '\\.')}'`;
      assert.match(runtimeStage, new RegExp(`^RUN apk add --no-cache [^\\r\\n]*${constraint}`, 'm'),
        `${path} must install patched musl and utilities for CVE-2026-107891`);
    }
    if (/^alpine:3\.22@/.test(runtimeStage)) {
      for (const pkg of ['libcrypto3', 'libssl3']) {
        assert.match(runtimeStage, new RegExp(`^RUN apk add --no-cache [^\\r\\n]*'${pkg}>=3\\.5\\.9-r2'`, 'm'),
          `${path} must install patched OpenSSL for CVE-2026-124709 and CVE-2026-107493`);
      }
    }
  }
  const workerRuntime = read('Dockerfile.worker').split(/^FROM\s+/m).at(-1);
  assert.match(workerRuntime, /^RUN apk add --no-cache [^\r\n]*'sqlite-libs>=3\.49\.2-r2'/m,
    'Dockerfile.worker must install patched SQLite runtime libraries (3.49.2-r2 minimum)');
  const backupRuntime = read('Dockerfile.backup').split(/^FROM\s+/m).at(-1);
  for (const pkg of ['postgresql18-client', 'libpq']) {
    const constraint = `'${pkg}>=18\\.7-r0'`;
    assert.match(backupRuntime, new RegExp(`^RUN apk add --no-cache [^\\r\\n]*${constraint}`, 'm'),
      'Dockerfile.backup must install patched PostgreSQL client and libpq (18.7-r0 minimum)');
  }
  const images = read('.github/workflows/docker-images.yml');
  const names = [...images.matchAll(/^name: (.+)\r?$/gm)];
  assert.equal(names.length, 1, 'Exactly one literal workflow name is required');
  const workflowName = names[0][1].trim();
  assert(['Docker Images', 'Release Images'].includes(workflowName), 'Unsupported signed image workflow name');
  matrix(job(images, 'pull-request-build'), services, 'PR build');
  const publish = job(images, 'publish');
  matrix(publish, services, 'Signed publication');
  assert(publish.includes('needs: [validate_source, quality-gate]'), 'Publication must require the exact-SHA quality gate');
  const gate = job(images, 'quality-gate');
  assert(gate.includes('--workflow ci.yml') && gate.includes('--sha "${GITHUB_SHA}"'), 'Quality gate must check exact-SHA CI');
  const deployCall = job(images, 'deploy-dev');
  assert(deployCall.includes('needs: [quality-gate, publish]') && deployCall.includes('uses: ./.github/workflows/deploy-dev.yml'), 'DEV must reuse the tested publication workflow');
  assert(deployCall.includes('source_sha: ${{ github.sha }}'), 'Reusable deployment must receive exact source SHA');
  matrix(read('.github/workflows/nightly-quality.yml'), services, 'Nightly image scan');
  const compose = read('docker-compose.prod.yml') + '\n' + read('docker-compose.dev-web.yml');
  assert.deepEqual(inventory([...compose.matchAll(/dockerfile:\s*(Dockerfile\.[a-z0-9-]+)/g)].map(m => m[1].slice(11))), services, 'Compose image inventory differs');
  const verifier = read('scripts/deploy/verify-release-images.sh');
  const declared = verifier.match(/^services=\(([a-z0-9 -]+)\)/m);
  assert(declared, 'Verifier image inventory must be explicit');
  assert.deepEqual(inventory(declared[1].trim().split(/\s+/)), services, 'Verifier image inventory differs');
  assert(verifier.includes('git show "${revision}:.github/workflows/docker-images.yml"') && verifier.includes('--certificate-github-workflow-name "${workflow_name}"'), 'Certificate name must come from the exact source revision');
  for (const flag of ['--certificate-identity', '--certificate-oidc-issuer', '--certificate-github-workflow-ref', '--certificate-github-workflow-repository', '--certificate-github-workflow-sha']) {
    assert(verifier.includes(flag), `Missing signature requirement ${flag}`);
  }
  const dev = read('.github/workflows/deploy-dev.yml');
  const rollout = job(dev, 'deploy');
  assert(rollout.includes('fetch-depth: 0'), 'Rollback signature verification requires source history');
  assert(rollout.includes('ref: ${{ needs.validate_source.outputs.sha }}'), 'Rollout must checkout the exact validated SHA');
  const verify = rollout.indexOf('- name: Verify signed DEV GHCR images');
  const ssh = rollout.indexOf('- name: Prepare SSH');
  assert(verify >= 0 && ssh > verify && rollout.includes('bash scripts/deploy/verify-release-images.sh'), 'Independent signature verification must run before SSH');
  assert(rollout.includes('- name: Run DEV smoke') && rollout.includes('bash scripts/deploy/smoke-dev.sh'), 'Deployment smoke is mandatory');
  assert(rollout.includes('group: dev-deploy') && rollout.includes('cancel-in-progress: false'), 'Mutating DEV rollout must remain serialized');
  assert(read('.github/workflows/ci.yml').includes('./scripts/ci/validate-release-contract.ps1'), 'CI must execute the same release contract as local preflight');
  const preflight = read('scripts/ci/dev-deploy-preflight.ps1');
  const stages = [...(preflight.match(/^\$stageNames = @\(([^\r\n]+)\)/m)?.[1] ?? '').matchAll(/"([a-z-]+)"/g)].map(match => match[1]);
  assert.deepEqual(stages, ['source-fast', 'release-contract', 'audit', 'govulncheck', 'infrastructure', 'trivy',
    'backend-tests', 'admin-checks', 'admin-tests', 'admin-build', 'platform-checks', 'platform-tests', 'platform-build', 'platform-packaging'],
  'Preflight stage inventory/order must retain every admission, test and build gate');
  const body = stage => {
    const found = preflight.match(new RegExp(`^        "${stage}" \\{([\\s\\S]*?)^        \\}`, 'm'));
    assert(found, `Missing executable stage body: ${stage}`);
    return found[1];
  };
  for (const pkg of ['admin', 'platform']) {
    assert(body(`${pkg}-checks`).includes(`Install-NpmDependenciesIfNeeded -PackagePath "web/${pkg}"`), `${pkg} checks must bootstrap lockfile-scoped dependencies`);
    for (const action of ['test', 'build']) {
      const stage = `${pkg}-${action === 'test' ? 'tests' : 'build'}`;
      const invocation = `Invoke-Native -Command $npmCommand -Arguments @("--prefix", "web/${pkg}", "run", "${action}")`;
      assert.equal(preflight.split(invocation).length - 1, 1, `${pkg} ${action} suite/build invocation must occur once`);
      assert(body(stage).includes(invocation), `Full suite/build invocation must remain inside ${stage}`);
    }
  }
  assert(body('platform-packaging').includes('@("--prefix", "web/platform", "run", "test:packaging")'), 'Platform packaging stage must execute its check');
  assert(/^\$stageNames = @\("source-fast",/m.test(preflight), 'Early source-fast checks must be the first full preflight stage');
  assert(/"source-fast"\s*\{\s*& pwsh -NoProfile -File scripts\/ci\/release-source-check\.ps1/.test(preflight), 'Full preflight must execute early source checks');
  const preparation = preflight.slice(preflight.indexOf('if ($Prepare) {'), preflight.indexOf('$branch = Get-GitOutput'));
  const early = preparation.indexOf('& pwsh -NoProfile -File scripts/ci/release-source-check.ps1 -BaseRef $BaseRef');
  assert(early >= 0 && preparation.indexOf('"--capture"') > early, 'Preparation must execute early source checks before inventory capture');
  assert(read('.github/workflows/ci.yml').includes(' scripts/ci/release-source-check.test.mjs'), 'CI must execute early source selector regressions');
  assert(read('.github/workflows/ci.yml').includes('node scripts/ci/release-linux-check.mjs'), 'CI must execute the same native Linux release guard');
  return { workflowName, services };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const root = resolve(import.meta.dirname, '../..');
    const result = validateReleaseContract(p => readFileSync(resolve(root, p), 'utf8'), readdirSync(root).filter(p => p.startsWith('Dockerfile.')));
    console.log(`Release contract OK: ${result.workflowName}; ${result.services.length} exact-source images; CI, signatures, rollout and smoke agree.`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
