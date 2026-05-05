const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');

const providerName = process.argv[2];

if (!providerName) {
  console.error('Usage: node build.js <providerName>');
  process.exit(1);
}

const inputPath = path.join('src', providerName, 'index.js');
const outputPath = path.join('providers', `${providerName}.js`);

if (!fs.existsSync(inputPath)) {
  console.error(`Source file not found: ${inputPath}`);
  process.exit(1);
}

esbuild.build({
  entryPoints: [inputPath],
  bundle: true,
  platform: 'node',        // ← changed from 'neutral'
  format: 'cjs',           // ← force CommonJS output
  target: ['es6'],
  outfile: outputPath,
  minify: false,
}).then(() => {
  console.log(`✅ Built: ${outputPath}`);
}).catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);});