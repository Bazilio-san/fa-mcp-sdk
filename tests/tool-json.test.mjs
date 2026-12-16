import assert from 'node:assert/strict';
import test from 'node:test';

import { appConfig } from '../dist/core/bootstrap/init-config.js';
import { mirrorStructuredContent } from '../dist/core/mcp/catalog.js';
import { formatToolError, formatToolResult, getJsonFromResult } from '../dist/core/utils/formatToolResult.js';
import { ppj } from '../dist/core/utils/utils.js';

const payload = { data: [{ text: 'a  b\n"c"', count: 0, missing: null }], ok: false };
const pretty = JSON.stringify(payload, null, 2);
const compact = JSON.stringify(payload);
const { tools } = appConfig.mcp;

for (const compactJson of [undefined, false, true]) {
  test(`generated tool text with compactJson = ${compactJson}`, (t) => {
    const original = { ...tools };
    t.after(() => {
      delete tools.compactJson;
      Object.assign(tools, original);
    });
    tools.answerAs = 'text';
    if (compactJson === undefined) {
      delete tools.compactJson;
    } else {
      tools.compactJson = compactJson;
    }
    const expected = compactJson ? compact : pretty;
    assert.equal(ppj(payload), pretty);
    for (const format of [formatToolResult, formatToolError]) {
      tools.answerAs = 'text';
      const result = format(payload);
      assert.equal(result.structuredContent, undefined);
      assert.deepEqual(result.content, [{ type: 'text', text: expected }]);
      assert.equal(!!result.isError, format === formatToolError);
      assert.deepEqual(getJsonFromResult(result), payload);
      assert.equal(format(pretty).content[0].text, pretty);
      tools.answerAs = 'structuredContent';
      const structured = mirrorStructuredContent(format(payload), {});
      assert.deepEqual(structured.content, result.content);
      assert.equal(structured.isError, result.isError);
      assert.deepEqual(structured.structuredContent, payload);
      const explicit = [{ type: 'text', text: 'Short explanation' }];
      assert.equal(mirrorStructuredContent({ ...format(payload), content: explicit }, {}).content, explicit);
      const ui = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } };
      assert.deepEqual(mirrorStructuredContent(format(payload), ui).content, []);
    }
  });
}
