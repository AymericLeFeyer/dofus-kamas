// Configuration lue dans l'environnement.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PORT = Number(process.env.PORT || 3000);
export const HOST = process.env.HOST || '127.0.0.1'; // 0.0.0.0 dans Docker
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(here, '..', 'data'));
export const DOFUSDB_URL = (process.env.DOFUSDB_URL || 'https://api.dofusdb.fr').replace(/\/$/, '');
fs.mkdirSync(DATA_DIR, { recursive: true });
