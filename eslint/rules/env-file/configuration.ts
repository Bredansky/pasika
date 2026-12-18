import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface EnvFileFileSystem {
  exists: (file: string) => boolean;
  readText: (file: string) => string;
}

export interface EnvFile {
  name: string;
  content: string;
}

const envFileNames = [".env.example", ".env"] as const;

const physicalEnvFileFileSystem: EnvFileFileSystem = {
  exists: existsSync,
  readText: (file) => readFileSync(file, "utf8"),
};

export function loadEnvFiles(root: string, fs: EnvFileFileSystem = physicalEnvFileFileSystem): EnvFile[] {
  const files: EnvFile[] = [];
  for (const name of envFileNames) {
    const file = path.join(root, name);
    if (!fs.exists(file)) continue;
    try {
      files.push({ name, content: fs.readText(file) });
    } catch {
      // An unreadable env file is treated as absent so the rule can still lint the other file.
    }
  }
  return files;
}
