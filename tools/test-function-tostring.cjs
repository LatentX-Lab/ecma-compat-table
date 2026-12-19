const { strictEqual } = require("assert");

// Inspired by https://github.com/tc39/test262/blob/main/test/built-ins/Function/prototype/toString/function-declaration.js
/* outside */ function /* keep */ example() {  return 42; } /* outside */

const source = example.toString();
console.log(source);
strictEqual(source, "function /* keep */ example() {  return 42; }");
