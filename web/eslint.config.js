import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
    { ignores: ["dist", "playwright-report", "test-results"] },
    js.configs.recommended,
    tseslint.configs.strict,
    reactHooks.configs.flat.recommended,
    {
        // TanStack Table returns functions that React Compiler cannot memoize.
        // This project does not use React Compiler.
        rules: { "react-hooks/incompatible-library": "off" },
    },
);
