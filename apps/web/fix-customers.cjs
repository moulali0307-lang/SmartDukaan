const fs = require("fs");
const ts = require("typescript");

const path = "src/pages/Customers.tsx";
const source = fs.readFileSync(path, "utf8");

const ast = ts.createSourceFile(
  path,
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX
);

const names = [
  "editCustomer",
  "toggleCustomerStatus"
];

const functions = [];

function visit(node) {
  if (
    ts.isFunctionDeclaration(node) &&
    node.name &&
    names.includes(node.name.text)
  ) {
    functions.push({
      name: node.name.text,
      start: node.getStart(ast),
      end: node.getEnd(),
      parent: node.parent,
      line: ast.getLineAndCharacterOfPosition(
        node.getStart(ast)
      ).line + 1
    });
  }

  ts.forEachChild(node, visit);
}

visit(ast);

const remove = [];

for (const name of names) {
  const matches = functions.filter(f => f.name === name);

  console.log(name, matches.map(f => f.line));

  const nested = matches.filter(f =>
    ts.isBlock(f.parent) &&
    ts.isArrowFunction(f.parent.parent) &&
    ts.isCallExpression(f.parent.parent.parent) &&
    f.parent.parent.parent.expression.getText(ast) === "useEffect"
  );

  if (matches.length !== 2 || nested.length !== 1) {
    throw new Error(
      "Unexpected function structure. No changes made."
    );
  }

  remove.push(nested[0]);
}

let updated = source;

remove.sort((a, b) => b.start - a.start);

for (const item of remove) {
  updated =
    updated.slice(0, item.start) +
    updated.slice(item.end);
}

const checked = ts.createSourceFile(
  path,
  updated,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX
);

if (checked.parseDiagnostics.length > 0) {
  throw new Error("Syntax validation failed. No changes made.");
}

fs.copyFileSync(path, path + "." + Date.now() + ".bak");
fs.writeFileSync(path, updated, "utf8");

console.log("Duplicate functions removed safely.");
