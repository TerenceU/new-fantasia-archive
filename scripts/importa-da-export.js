#!/usr/bin/env node
/**
 * Importazione una tantum: converte un progetto esportato da Fantasia Archive (i file .txt in
 * formato pouchdb-replication-stream) in una cartella dati, con un file JSON per scheda.
 *
 * Uso:  node scripts/importa-da-export.js <cartella-export> <cartella-dati>
 *
 * - La cartella di export viene solo letta.
 * - Nella cartella dati vengono create le sottocartelle per tipo e il file fa-cartella-dati.json.
 * - Si ferma se la cartella dati è già una cartella dati (per non mescolare due progetti),
 *   a meno di aggiungere --sovrascrivi.
 * - Il formato dei file è lo stesso che scrive l'app (src/scripts/fileSync/fileSync.ts).
 */
const fs = require("fs")
const path = require("path")

const STRIPPED_KEYS = ["_rev", "_revisions", "_conflicts", "_attachments", "isNew", "hasEdits", "editMode", "scrollDistance"]
const MARKER_FILE = "fa-cartella-dati.json"

const serializeDoc = (doc) => {
  const clean = { _id: doc._id }
  if (doc.type !== undefined) {
    clean.type = doc.type
  }
  for (const key of Object.keys(doc)) {
    if (key === "_id" || key === "type" || STRIPPED_KEYS.includes(key)) {
      continue
    }
    clean[key] = doc[key]
  }
  return JSON.stringify(clean, null, 2) + "\n"
}

const fileNameFor = (id) => `${id.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`

/** Legge un file pouchdb-replication-stream: header, blocchi {"docs":[...]}, {"seq":N} */
const readDump = (filePath) => {
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(l => l.trim())
  let expected = null
  const docs = new Map()
  for (const line of lines) {
    const obj = JSON.parse(line)
    if (obj.db_info) {
      expected = obj.db_info.doc_count
    }
    if (Array.isArray(obj.docs)) {
      for (const doc of obj.docs) {
        // Nel dump possono comparire più revisioni dello stesso documento: vince l'ultima
        docs.set(doc._id, doc)
      }
    }
  }
  for (const [id, doc] of docs) {
    if (doc._deleted || id.startsWith("_design/")) {
      docs.delete(id)
    }
  }
  return { expected, docs }
}

const main = () => {
  const args = process.argv.slice(2).filter(a => !a.startsWith("--"))
  const overwrite = process.argv.includes("--sovrascrivi")
  if (args.length !== 2) {
    console.error("Uso: node scripts/importa-da-export.js <cartella-export> <cartella-dati> [--sovrascrivi]")
    process.exit(1)
  }
  const [source, dest] = args.map(a => path.resolve(a))

  if (dest.split(path.sep).some(part => part.toUpperCase() === "BCK")) {
    console.error("La cartella dati non può stare dentro una cartella BCK.")
    process.exit(1)
  }
  if (fs.existsSync(path.join(dest, MARKER_FILE)) && !overwrite) {
    console.error(`${dest} è già una cartella dati. Usa --sovrascrivi per scriverci sopra.`)
    process.exit(1)
  }

  const dumps = fs.readdirSync(source).filter(f => f.endsWith(".txt"))
  if (!dumps.includes("project-data.txt")) {
    console.error(`${source} non sembra un export di Fantasia Archive (manca project-data.txt).`)
    process.exit(1)
  }

  let total = 0
  let problems = 0
  for (const file of dumps) {
    const dbName = path.basename(file, ".txt")
    // I blueprint vengono ricreati dall'app a ogni avvio: non servono nella cartella dati
    if (dbName === "blueprints") {
      continue
    }
    const { expected, docs } = readDump(path.join(source, file))
    const dir = path.join(dest, dbName)
    fs.mkdirSync(dir, { recursive: true })
    for (const doc of docs.values()) {
      fs.writeFileSync(path.join(dir, fileNameFor(doc._id)), serializeDoc(doc), "utf8")
    }
    const written = fs.readdirSync(dir).filter(f => f.endsWith(".json")).length
    const ok = expected === null || expected === docs.size
    if (!ok) {
      problems++
    }
    total += docs.size
    console.log(`${ok ? "ok " : "!! "} ${dbName.padEnd(16)} ${String(docs.size).padStart(5)} schede (attese ${expected}, file nella cartella ${written})`)
  }

  fs.writeFileSync(path.join(dest, MARKER_FILE), JSON.stringify({
    descrizione: "Cartella dati di Fantasia Archive: una sottocartella per tipo, un file JSON per scheda.",
    creata: new Date().toISOString(),
    importataDa: source
  }, null, 2) + "\n", "utf8")

  console.log(`\nTotale: ${total} schede in ${dest}`)
  if (problems > 0) {
    console.log(`Attenzione: ${problems} tipi con un numero di schede diverso da doc_count.`)
    process.exitCode = 2
  }
}

main()
