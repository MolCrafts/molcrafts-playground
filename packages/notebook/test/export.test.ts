import assert from "node:assert/strict";
import { test } from "node:test";

import { codeCell, emptyNotebook, markdownCell, rawCell } from "@molcrafts/playground-runtime";

import { notebookToScript, scriptName } from "../src/notebook/export.ts";

test("code verbatim, markdown as comments, raw dropped, magics guarded", () => {
  const script = notebookToScript({
    ...emptyNotebook(),
    cells: [
      markdownCell("# Title\n\nSome text"),
      { ...codeCell("%matplotlib inline\nimport numpy as np\n"), execution_count: 3 },
      rawCell("not python"),
      codeCell("!pip list\nprint(np.pi)"),
    ],
  });
  assert.equal(
    script,
    [
      "#!/usr/bin/env python",
      "# coding: utf-8",
      "# # Title\n#\n# Some text",
      "# In[3]:\n\n\n# %matplotlib inline\nimport numpy as np",
      "# In[ ]:\n\n\n# !pip list\nprint(np.pi)",
    ].join("\n\n\n") + "\n",
  );
});

test("the script is named after the notebook", () => {
  assert.equal(scriptName("work/analysis.ipynb"), "analysis.py");
});
