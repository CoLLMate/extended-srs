// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { inspectQuintFile } from './traceConfig.ts';
import type { DriverLanguage, GeneratedDriverFile } from './types.ts';

function toPascalCase(name: string): string {
  return name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function toSnakeCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .toLowerCase();
}

function renderTypeScriptDriver(moduleName: string, vars: string[], actions: string[]): string {
  const typeName = `${toPascalCase(moduleName)}AbstractState`;
  const className = `${toPascalCase(moduleName)}MbtDriver`;
  const varFields =
    vars.length > 0 ? vars.map((v) => `  ${v}: unknown;`).join('\n') : '  [key: string]: unknown;';
  const actionList = actions.length > 0 ? actions.map((a) => `'${a}'`).join(' | ') : 'string';

  return `// Auto-generated MBT trace replay driver skeleton for Quint module "${moduleName}".
// Implements the shared Extended SRS MBT Driver Contract: init -> step -> projectState -> compareStates.

export interface ${typeName} {
${varFields}
}

export type ${toPascalCase(moduleName)}ActionName = ${actionList};

export interface MbtDriverContract {
  readonly name: string;
  readonly language: 'typescript';
  init(initialState: Record<string, unknown>): void | Promise<void>;
  step(
    prevState: Record<string, unknown>,
    nextState: Record<string, unknown>,
    stepIndex: number,
  ): void | Promise<void>;
  projectState(): Record<string, unknown> | Promise<Record<string, unknown>>;
}

export class ${className} implements MbtDriverContract {
  readonly name = '${moduleName}-ts-driver';
  readonly language = 'typescript' as const;

  init(initialState: Record<string, unknown>): void {
    // TODO: Reset the SUT (system under test) to match initialState.
    void initialState;
  }

  step(
    prevState: Record<string, unknown>,
    nextState: Record<string, unknown>,
    stepIndex: number,
  ): void {
    // TODO: Decode the transition from prevState -> nextState and invoke the SUT.
    void prevState;
    void nextState;
    void stepIndex;
  }

  projectState(): Record<string, unknown> {
    // TODO: Project the SUT's concrete state into the abstract state matching Quint vars.
    return {
${vars.map((v) => `      ${v}: undefined,`).join('\n')}
    };
  }
}
`;
}

function renderGoDriver(moduleName: string, vars: string[], actions: string[]): string {
  const pkgName = toSnakeCase(moduleName);
  const structName = `${toPascalCase(moduleName)}Driver`;
  const varComments =
    vars.length > 0 ? vars.map((v) => `// - ${v}`).join('\n') : '// - (no vars discovered)';
  const actionComments =
    actions.length > 0
      ? actions.map((a) => `// - ${a}`).join('\n')
      : '// - (no actions discovered)';

  return `// Auto-generated MBT trace replay driver skeleton for Quint module "${moduleName}".
// Implements the shared Extended SRS MBT Driver Contract: Init -> Step -> ProjectState.
package ${pkgName}

import "fmt"

// Abstract state variables from Quint:
${varComments}
// Actions from Quint:
${actionComments}

type AbstractState map[string]any

type MbtDriver interface {
	Name() string
	Init(initialState AbstractState) error
	Step(prevState AbstractState, nextState AbstractState, stepIndex int) error
	ProjectState() (AbstractState, error)
}

type ${structName} struct{}

func New${structName}() *${structName} {
	return &${structName}{}
}

func (d *${structName}) Name() string {
	return "${moduleName}-go-driver"
}

func (d *${structName}) Init(initialState AbstractState) error {
	// TODO: Reset the SUT to match initialState.
	_ = initialState
	return nil
}

func (d *${structName}) Step(prevState AbstractState, nextState AbstractState, stepIndex int) error {
	// TODO: Decode transition from prevState -> nextState and invoke the SUT.
	_ = prevState
	_ = nextState
	_ = stepIndex
	return nil
}

func (d *${structName}) ProjectState() (AbstractState, error) {
	// TODO: Project the SUT's concrete state into the abstract state matching Quint vars.
	return AbstractState{}, fmt.Errorf("ProjectState not implemented for %s", d.Name())
}
`;
}

function renderRustDriver(moduleName: string, vars: string[], actions: string[]): string {
  const structName = `${toPascalCase(moduleName)}Driver`;
  const varComments =
    vars.length > 0 ? vars.map((v) => `// - ${v}`).join('\n') : '// - (no vars discovered)';
  const actionComments =
    actions.length > 0
      ? actions.map((a) => `// - ${a}`).join('\n')
      : '// - (no actions discovered)';

  return `// Auto-generated MBT trace replay driver skeleton for Quint module "${moduleName}".
// Implements the shared Extended SRS MBT Driver Contract: init -> step -> project_state.

use serde_json::Value;
use std::collections::BTreeMap;

// Abstract state variables from Quint:
${varComments}
// Actions from Quint:
${actionComments}

pub type AbstractState = BTreeMap<String, Value>;

pub trait MbtDriver {
    fn name(&self) -> &str;
    fn init(&mut self, initial_state: &AbstractState) -> Result<(), String>;
    fn step(
        &mut self,
        prev_state: &AbstractState,
        next_state: &AbstractState,
        step_index: usize,
    ) -> Result<(), String>;
    fn project_state(&self) -> Result<AbstractState, String>;
}

#[derive(Default)]
pub struct ${structName};

impl MbtDriver for ${structName} {
    fn name(&self) -> &str {
        "${moduleName}-rust-driver"
    }

    fn init(&mut self, _initial_state: &AbstractState) -> Result<(), String> {
        // TODO: Reset the SUT to match initial_state.
        Ok(())
    }

    fn step(
        &mut self,
        _prev_state: &AbstractState,
        _next_state: &AbstractState,
        _step_index: usize,
    ) -> Result<(), String> {
        // TODO: Decode transition from prev_state -> next_state and invoke the SUT.
        Ok(())
    }

    fn project_state(&self) -> Result<AbstractState, String> {
        // TODO: Project the SUT's concrete state into the abstract state matching Quint vars.
        Err(format!("project_state not implemented for {}", self.name()))
    }
}
`;
}

/**
 * Generate a trace replay driver skeleton for `typescript`, `go`, or `rust`
 * from a Quint model file.
 */
export async function generateDriverSkeleton(
  quintFilePath: string,
  language: DriverLanguage,
  overrideModuleName?: string,
): Promise<GeneratedDriverFile> {
  const summary = await inspectQuintFile(quintFilePath);
  const moduleName =
    overrideModuleName ??
    summary.moduleName ??
    path.basename(quintFilePath, path.extname(quintFilePath));
  const snake = toSnakeCase(moduleName);

  if (language === 'typescript') {
    return {
      language,
      fileName: `${snake}_driver.ts`,
      content: renderTypeScriptDriver(moduleName, summary.vars, summary.actions),
      vars: summary.vars,
      actions: summary.actions,
      moduleName,
    };
  }
  if (language === 'go') {
    return {
      language,
      fileName: `${snake}_driver.go`,
      content: renderGoDriver(moduleName, summary.vars, summary.actions),
      vars: summary.vars,
      actions: summary.actions,
      moduleName,
    };
  }
  return {
    language,
    fileName: `${snake}_driver.rs`,
    content: renderRustDriver(moduleName, summary.vars, summary.actions),
    vars: summary.vars,
    actions: summary.actions,
    moduleName,
  };
}

/**
 * Verify that a generated driver skeleton contains the required contract symbols
 * for its target language.
 */
export function verifyGeneratedDriverContract(driver: GeneratedDriverFile): {
  valid: boolean;
  missingSymbols: string[];
} {
  const requiredByLang: Record<DriverLanguage, string[]> = {
    typescript: ['MbtDriverContract', 'init(', 'step(', 'projectState('],
    go: ['type MbtDriver interface', 'Init(', 'Step(', 'ProjectState('],
    rust: ['pub trait MbtDriver', 'fn init(', 'fn step(', 'fn project_state('],
  };

  const missingSymbols = requiredByLang[driver.language].filter(
    (symbol) => !driver.content.includes(symbol),
  );
  return {
    valid: missingSymbols.length === 0,
    missingSymbols,
  };
}

export async function writeGeneratedDriver(
  outputDir: string,
  driver: GeneratedDriverFile,
): Promise<string> {
  await fs.mkdir(outputDir, { recursive: true });
  const targetPath = path.join(outputDir, driver.fileName);
  await fs.writeFile(targetPath, driver.content, 'utf8');
  return targetPath;
}
