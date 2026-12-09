import { createRequire } from "module";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

// eslint-plugin-react (inside eslint-config-next) cannot detect the React version under ESLint 10: its detection calls a removed
// function and lint stops. So the installed version is read here and given to it.
const { version: reactVersion } = createRequire(import.meta.url)("react/package.json");

// eslint-config-next ships these two as flat configs, so no compatibility layer is needed.
const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, { settings: { react: { version: reactVersion } } }];

export default eslintConfig;
