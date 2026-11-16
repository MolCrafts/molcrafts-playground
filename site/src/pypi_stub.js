/**
 * Replaces `@jupyterlite/pyodide-kernel/lib/_pypi.js`.
 * The kernel receives flat sibling URLs for the worker and piplite wheels.
 * Leaving the upstream module in would make the bundler treat `.whl` files
 * as JavaScript.
 */
export const allJSONUrl = { default: "" };
export const pipliteWheelUrl = { default: "" };
export const ipykernelWheelUrl = { default: "" };
export const pyodide_kernelWheelUrl = { default: "" };
export const widgetsnbextensionWheelUrl = { default: "" };
export const widgetsnbextensionWheelUrl1 = { default: "" };
