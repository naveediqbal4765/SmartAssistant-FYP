const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const outFile = path.join(__dirname, 'build-result.txt');

try {
  const output = execSync('npx vite build', {
    cwd: __dirname,
    encoding: 'utf8',
    timeout: 120000,
    stdio: ['pipe', 'pipe', 'pipe']
  });
  fs.writeFileSync(outFile, 'SUCCESS\n' + output);
  console.log('BUILD OK - see build-result.txt');
} catch (e) {
  const combined = 'FAIL\nSTDOUT:\n' + (e.stdout || '') + '\nSTDERR:\n' + (e.stderr || '');
  fs.writeFileSync(outFile, combined);
  console.log('BUILD FAILED - see build-result.txt');
}