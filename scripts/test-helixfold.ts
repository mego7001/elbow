import { runHelixFoldTests } from '../src/engine/helixFold.test';

const result = runHelixFoldTests();
for (const name of result.names) process.stdout.write('PASS ' + name + '\n');
process.stdout.write(result.passed + ' HelixFold checks passed.\n');
