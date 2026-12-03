#!/usr/bin/env bun
import * as Alchemist from "alchemy/Alchemist";
import * as Effect from "effect/Effect";
import packageJson from "../../package.json" with { type: "json" };
import { runCli } from "./cli.ts";

const exitCode = await Effect.runPromise(
  runCli(process.argv.slice(2), { version: packageJson.version }).pipe(
    Effect.provide(Alchemist.layer()),
    Effect.scoped,
  ),
);

process.exit(exitCode);
