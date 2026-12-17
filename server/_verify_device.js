const D = require('./models/Device');
const fs = require('fs');
const path = require('path');

const paths = Object.keys(D.schema.paths);
const indexes = D.schema.indexes();

let out = '';
out += 'SCHEMA PATHS: ' + paths.length + '\n';
out += 'INDEXES: ' + indexes.length + '\n\n';

out += '--- PATHS ---\n';
paths.forEach(function(k) { out += '  ' + k + '\n'; });

out += '\n--- INDEXES ---\n';
indexes.forEach(function(i) { out += '  ' + JSON.stringify(i) + '\n'; });

const outPath = path.join(__dirname, 'verify_out.txt');
fs.writeFileSync(outPath, out, 'utf8');
console.log('Written to: ' + outPath);
console.log(out);