/**
 * Cartella dati: ogni scheda vive come file JSON in <cartella>/<tipo>/<id>.json.
 *
 * - App -> file: ascolta i "changes" di PouchDB e scrive (o cancella) il file corrispondente.
 * - File -> app: sorveglia la cartella (fs.watch ricorsivo) e porta in PouchDB le modifiche
 *   fatte da fuori (OneDrive, un editor, Claude), poi avvisa l'interfaccia.
 * - All'avvio la cartella vince: PouchDB viene allineato ai file.
 *
 * I cicli si fermano da soli: un file viene riscritto solo se il suo contenuto cambia
 * e un documento viene salvato in PouchDB solo se è diverso da quello che c'è già.
 */
import fs from "fs"
import path from "path"
import PouchDB from "pouchdb"

/** File che identifica una cartella dati di Fantasia Archive */
export const MARKER_FILE = "fa-cartella-dati.json"
const LINK_KEY = "fa-dataFolder"
const PROJECT_DB = "project-data"

/** Campi che non finiscono nei file: interni di PouchDB o solo dell'interfaccia */
const STRIPPED_KEYS = ["_rev", "_revisions", "_conflicts", "_attachments", "isNew", "hasEdits", "editMode", "scrollDistance"]

type AnyDoc = { _id: string, _rev?: string, type?: string, [key: string]: any }

export type ExternalChangeHandler = (dbName: string, id: string, doc: AnyDoc | null) => void

/****************************************************************/
// Collegamento cartella <-> progetto
/****************************************************************/

export const getLinkedFolder = (): string | null => {
  return window.localStorage.getItem(LINK_KEY)
}

export const setLinkedFolder = (folder: string | null) => {
  if (folder) {
    window.localStorage.setItem(LINK_KEY, folder)
  }
  else {
    window.localStorage.removeItem(LINK_KEY)
  }
}

export const isDataFolder = (folder: string) => {
  return fs.existsSync(path.join(folder, MARKER_FILE))
}

/****************************************************************/
// Serializzazione
/****************************************************************/

/**
 * Trasforma un documento nel testo esatto del suo file.
 * Chiavi in ordine fisso: _id e type in cima, il resto come arriva.
 */
export const serializeDoc = (doc: AnyDoc): string => {
  const clean: AnyDoc = { _id: doc._id }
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

const fileNameFor = (id: string) => `${id.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`

const filePathFor = (root: string, dbName: string, id: string) => path.join(root, dbName, fileNameFor(id))

/** Scrive in modo atomico (file temporaneo + rinomina), e solo se il contenuto cambia */
const writeIfChanged = (filePath: string, content: string) => {
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, "utf8") === content) {
    return false
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.tmp`
  fs.writeFileSync(tmpPath, content, "utf8")
  fs.renameSync(tmpPath, filePath)
  return true
}

const readDocFile = (filePath: string): AnyDoc | null => {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as AnyDoc
    return (parsed && typeof parsed._id === "string") ? parsed : null
  }
  catch (e) {
    return null
  }
}

/** Legge tutti i documenti di un tipo dalla cartella (id -> documento) */
const readFolderDocs = (root: string, dbName: string) => {
  const dir = path.join(root, dbName)
  const docs = new Map<string, AnyDoc>()
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".json")) {
      continue
    }
    const doc = readDocFile(path.join(dir, file))
    if (doc) {
      docs.set(doc._id, doc)
    }
  }
  return docs
}

/** Salva in PouchDB il contenuto del file, se diverso. Restituisce true se ha salvato. */
const putIfDifferent = async (db: PouchDB.Database, fileDoc: AnyDoc) => {
  let current: AnyDoc | null = null
  try {
    current = await db.get(fileDoc._id) as AnyDoc
  }
  catch (e) {
    current = null
  }
  if (current && serializeDoc(current) === serializeDoc(fileDoc)) {
    return false
  }
  const toSave: AnyDoc = { _id: fileDoc._id }
  for (const key of Object.keys(fileDoc)) {
    if (!STRIPPED_KEYS.includes(key)) {
      toSave[key] = fileDoc[key]
    }
  }
  if (current) {
    toSave._rev = current._rev
  }
  await db.put(toSave)
  return true
}

/****************************************************************/
// Esportazione e allineamento
/****************************************************************/

/** Scrive tutti i documenti di PouchDB nella cartella e la marca come cartella dati */
export const exportAllToFolder = async (root: string, dbNames: string[]) => {
  let count = 0
  for (const dbName of [...dbNames, PROJECT_DB]) {
    const db = new PouchDB(dbName)
    const rows = await db.allDocs({ include_docs: true })
    fs.mkdirSync(path.join(root, dbName), { recursive: true })
    for (const row of rows.rows) {
      if (row.id.startsWith("_design/")) {
        continue
      }
      writeIfChanged(filePathFor(root, dbName, row.id), serializeDoc(row.doc as unknown as AnyDoc))
      count++
    }
  }
  writeIfChanged(path.join(root, MARKER_FILE), JSON.stringify({
    descrizione: "Cartella dati di Fantasia Archive: una sottocartella per tipo, un file JSON per scheda.",
    creata: new Date().toISOString()
  }, null, 2) + "\n")
  return count
}

/** La cartella contiene un export di Fantasia Archive (i .txt di "Save current project")? */
export const isExportFolder = (folder: string) => {
  return fs.existsSync(path.join(folder, `${PROJECT_DB}.txt`))
}

/** Legge un file pouchdb-replication-stream: header, blocchi {"docs":[...]}, {"seq":N} */
const readDump = (filePath: string) => {
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(l => l.trim())
  let expected: number | null = null
  const docs = new Map<string, AnyDoc>()
  for (const line of lines) {
    const obj = JSON.parse(line) as { db_info?: { doc_count: number }, docs?: AnyDoc[] }
    if (obj.db_info) {
      expected = obj.db_info.doc_count
    }
    if (Array.isArray(obj.docs)) {
      // Possono comparire più revisioni dello stesso documento: vince l'ultima
      for (const doc of obj.docs) {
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

/**
 * Importazione una tantum: converte l'export .txt nella stessa cartella in cartella dati.
 * Prima copia i .txt in una sottocartella di backup datata; i .txt originali restano dove sono.
 * Restituisce l'elenco dei tipi il cui numero di schede non torna con doc_count.
 */
export const importExportFolder = (folder: string) => {
  if (folder.split(/[\\/]/).some(part => part.toUpperCase() === "BCK")) {
    throw new Error("La cartella BCK non si tocca: scegli la cartella del progetto, non il backup.")
  }
  const dumps = fs.readdirSync(folder).filter(f => f.endsWith(".txt"))

  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}-${pad(now.getMinutes())}`
  const backupDir = path.join(folder, `Backup export ${stamp}`)
  fs.mkdirSync(backupDir, { recursive: true })
  for (const file of dumps) {
    fs.copyFileSync(path.join(folder, file), path.join(backupDir, file))
  }

  const mismatches: string[] = []
  let count = 0
  for (const file of dumps) {
    const dbName = path.basename(file, ".txt")
    // I blueprint vengono ricreati dall'app a ogni avvio
    if (dbName === "blueprints") {
      continue
    }
    const { expected, docs } = readDump(path.join(folder, file))
    fs.mkdirSync(path.join(folder, dbName), { recursive: true })
    for (const doc of docs.values()) {
      writeIfChanged(filePathFor(folder, dbName, doc._id), serializeDoc(doc))
    }
    if (expected !== null && expected !== docs.size) {
      mismatches.push(`${dbName} (${docs.size} su ${expected})`)
    }
    count += docs.size
  }
  writeIfChanged(path.join(folder, MARKER_FILE), JSON.stringify({
    descrizione: "Cartella dati di Fantasia Archive: una sottocartella per tipo, un file JSON per scheda.",
    creata: new Date().toISOString(),
    backupExport: path.basename(backupDir)
  }, null, 2) + "\n")
  return { count, mismatches, backupDir }
}

/**
 * Allinea PouchDB alla cartella (la cartella vince).
 * Per prudenza un tipo viene saltato se la sua sottocartella manca o è vuota mentre il database
 * ha schede: è il caso tipico di OneDrive che non ha ancora scaricato i file.
 */
export const syncFolderToDatabase = async (root: string, dbNames: string[]) => {
  const report = { updated: 0, removed: 0, skipped: [] as string[] }
  for (const dbName of [...dbNames, PROJECT_DB]) {
    const db = new PouchDB(dbName)
    const dbRows = (await db.allDocs()).rows.filter(r => !r.id.startsWith("_design/"))
    const dir = path.join(root, dbName)
    const folderDocs = fs.existsSync(dir) ? readFolderDocs(root, dbName) : new Map<string, AnyDoc>()

    if (folderDocs.size === 0 && dbRows.length > 0) {
      report.skipped.push(dbName)
      continue
    }

    for (const fileDoc of folderDocs.values()) {
      if (await putIfDifferent(db, fileDoc)) {
        report.updated++
      }
    }
    for (const row of dbRows) {
      if (!folderDocs.has(row.id)) {
        await db.remove(row.id, row.value.rev)
        report.removed++
      }
    }
  }
  return report
}

/****************************************************************/
// Sincronizzazione continua
/****************************************************************/

let activeRoot: string | null = null
let changeFeeds: PouchDB.Core.Changes<any>[] = []
let watcher: fs.FSWatcher | null = null
const pendingFiles = new Map<string, ReturnType<typeof setTimeout>>()

/** Ultimo errore di scrittura, per mostrarlo all'utente */
export let lastSyncError: string | null = null

const startChangeFeed = (root: string, dbName: string) => {
  const db = new PouchDB(dbName)
  const feed = db.changes({ since: "now", live: true, include_docs: true })
    .on("change", (change: PouchDB.Core.ChangesResponseChange<any>) => {
      if (change.id.startsWith("_design/")) {
        return
      }
      try {
        const filePath = filePathFor(root, dbName, change.id)
        if (change.deleted) {
          if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath)
          }
        }
        else if (change.doc) {
          writeIfChanged(filePath, serializeDoc(change.doc as AnyDoc))
        }
        lastSyncError = null
      }
      catch (e) {
        lastSyncError = String(e)
        console.error("Cartella dati: scrittura non riuscita", e)
      }
    })
    .on("error", (e: any) => {
      // Il database è stato distrutto o chiuso: se la sincronizzazione è ancora attiva, si riparte
      console.warn("Cartella dati: feed interrotto", dbName, e)
      if (activeRoot === root) {
        setTimeout(() => {
          if (activeRoot === root) {
            changeFeeds = changeFeeds.filter(f => f !== feed)
            changeFeeds.push(startChangeFeed(root, dbName))
          }
        }, 1000)
      }
    })
  return feed
}

const handleFileEvent = async (root: string, dbNames: string[], relativePath: string, onExternalChange: ExternalChangeHandler) => {
  const parts = relativePath.split(/[\\/]/)
  if (parts.length !== 2 || !parts[1].endsWith(".json")) {
    return
  }
  const [dbName] = parts
  if (!dbNames.includes(dbName) && dbName !== PROJECT_DB) {
    return
  }

  const filePath = path.join(root, relativePath)
  const db = new PouchDB(dbName)

  // File cancellato: si cancella la scheda con lo stesso nome di file
  if (!fs.existsSync(filePath)) {
    const idFromName = path.basename(filePath, ".json")
    try {
      const current = await db.get(idFromName)
      await db.remove(current)
      onExternalChange(dbName, idFromName, null)
    }
    catch (e) {
      // già assente
    }
    return
  }

  const fileDoc = readDocFile(filePath)
  if (!fileDoc) {
    // JSON non valido o scritto a metà: si riprova al prossimo evento
    return
  }
  if (await putIfDifferent(db, fileDoc)) {
    const saved = await db.get(fileDoc._id) as AnyDoc
    onExternalChange(dbName, fileDoc._id, saved)
  }
}

/**
 * Avvia la sincronizzazione continua tra PouchDB e la cartella.
 * @param dbNames I tipi di scheda (id dei blueprint)
 * @param onExternalChange Chiamata quando una scheda cambia per una modifica esterna
 */
export const startFileSync = (root: string, dbNames: string[], onExternalChange: ExternalChangeHandler) => {
  stopFileSync()
  activeRoot = root

  for (const dbName of [...dbNames, PROJECT_DB]) {
    changeFeeds.push(startChangeFeed(root, dbName))
  }

  watcher = fs.watch(root, { recursive: true }, (_event, fileName) => {
    if (!fileName || fileName.endsWith(".tmp")) {
      return
    }
    const relativePath = fileName.toString()
    // Raggruppa le raffiche di eventi dello stesso file
    const previous = pendingFiles.get(relativePath)
    if (previous) {
      clearTimeout(previous)
    }
    pendingFiles.set(relativePath, setTimeout(() => {
      pendingFiles.delete(relativePath)
      handleFileEvent(root, dbNames, relativePath, onExternalChange).catch(e => {
        console.error("Cartella dati: lettura non riuscita", relativePath, e)
      })
    }, 300))
  })
  watcher.on("error", (e) => {
    console.error("Cartella dati: sorveglianza interrotta", e)
  })
}

export const stopFileSync = () => {
  activeRoot = null
  for (const feed of changeFeeds) {
    feed.cancel()
  }
  changeFeeds = []
  if (watcher) {
    watcher.close()
    watcher = null
  }
  for (const timer of pendingFiles.values()) {
    clearTimeout(timer)
  }
  pendingFiles.clear()
}
