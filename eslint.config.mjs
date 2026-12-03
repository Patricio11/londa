import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const clockRules = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: "Only lib/clock.ts reads the time. Take a Clock and call clock.now().",
  },
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: "Only lib/clock.ts reads the time. Take a Clock and call clock.now().",
  },
];

const rawControlRule = {
  selector: "JSXOpeningElement[name.name=/^(button|input|select|textarea|dialog)$/]",
  message: "Nothing default (DESIGN.md 6.1). Use the Londa component from components/ui.",
};

const config = [
  { ignores: [".next/**", "node_modules/**", "db/migrations/**", "next-env.d.ts", "test-results/**"] },
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx}"],
    ignores: ["lib/clock.ts"],
    rules: { "no-restricted-syntax": ["error", ...clockRules] },
  },
  {
    files: ["app/**/*.tsx", "components/**/*.tsx"],
    ignores: ["components/ui/**"],
    rules: { "no-restricted-syntax": ["error", ...clockRules, rawControlRule] },
  },
  {
    // The engine is pure: no database, no network, no framework.
    files: ["lib/engine/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: ["@/db/*", "drizzle-orm*", "postgres", "next/*", "node:*"] },
      ],
    },
  },
];

export default config;
