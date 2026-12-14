#!/usr/bin/env node
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { createRequire } from 'node:module';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { tools } from './protocol/tools.js';
import { dispatchTool } from './protocol/dispatch.js';
import { listGuideResources, readGuideResource } from './protocol/resources.js';

const require = createRequire(import.meta.url);
const { version: serverVersion } = require('../package.json') as { version: string };

async function main() {
  const server = new Server(
    { name: 'extended-srs-server', version: serverVersion },
    { capabilities: { tools: {}, resources: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    dispatchTool(
      process.env.EXTENDED_SRS_ROOT,
      request.params.name,
      request.params.arguments ?? {},
    ),
  );
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: listGuideResources(),
  }));
  server.setRequestHandler(ReadResourceRequestSchema, async (request) =>
    readGuideResource(request.params.uri),
  );
  await server.connect(new StdioServerTransport());
  console.error('Extended SRS MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Server error:', error);
  process.exit(1);
});
