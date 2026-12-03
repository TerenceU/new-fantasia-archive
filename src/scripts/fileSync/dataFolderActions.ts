import Vue from "vue"
import { remote } from "electron"
import { Loading, QSpinnerGears, QVueGlobals } from "quasar"
import { retrieveAllBlueprints } from "src/scripts/databaseManager/blueprintManager"
import { removeCurrentProject } from "src/scripts/projectManagement/projectManagent"
import { exportAllToFolder, getLinkedFolder, importExportFolder, isDataFolder, isExportFolder, setLinkedFolder, stopFileSync } from "src/scripts/fileSync/fileSync"
import path from "path"

const loadingSetup = (message: string) => ({
  message: `<h4>${message}</h4>`,
  spinnerColor: "primary",
  messageColor: "cultured",
  spinnerSize: 120,
  backgroundColor: "dark",
  spinner: QSpinnerGears as unknown as Vue
})

const ask = async (message: string, detail: string, confirmLabel: string) => {
  const answer = await remote.dialog.showMessageBox(remote.getCurrentWindow(), {
    type: "question",
    buttons: [confirmLabel, "Annulla"],
    defaultId: 0,
    cancelId: 1,
    message,
    detail
  })
  return answer.response === 0
}

/** Ricarica il progetto come fa "Load existing project", così DocumentLayout riallinea e riavvia la sorveglianza */
const reloadProject = async (vueRouter: any, vueInstance: any) => {
  /* eslint-disable @typescript-eslint/no-unsafe-call */
  await vueRouter.push({ path: "/" }).catch(() => undefined)
  await new Promise(resolve => setTimeout(resolve, 1000))
  vueRouter.push({ path: "/project" }).catch(() => undefined)
  vueInstance.SSET_resetDocuments()
  vueInstance.SSET_resetAllDocuments()
  /* eslint-enable @typescript-eslint/no-unsafe-call */
}

/**
 * Collega il progetto a una cartella dati.
 * - Cartella già usata come cartella dati: il progetto viene aperto da lì.
 * - Altra cartella: il progetto attuale viene scritto lì, una sottocartella per tipo.
 */
export const chooseDataFolder = async (vueRouter: any, quasar: QVueGlobals, vueInstance: any, projectExists: boolean) => {
  const result = await remote.dialog.showOpenDialog(remote.getCurrentWindow(), {
    title: "Scegli la cartella dati",
    defaultPath: getLinkedFolder() || undefined,
    properties: ["openDirectory", "createDirectory"]
  })
  const folder = result.filePaths[0]
  if (!folder) {
    return
  }

  const openFromFolder = async () => {
    Loading.show(loadingSetup("Apertura della cartella dati..."))
    await removeCurrentProject()
    setLinkedFolder(folder)
    Loading.hide()
    await reloadProject(vueRouter, vueInstance)
    quasar.notify({ type: "positive", message: "Progetto aperto dalla cartella dati" })
  }

  if (isDataFolder(folder)) {
    const ok = await ask(
      "Aprire il progetto da questa cartella?",
      `${folder}\n\nIl progetto attualmente aperto nell'app verrà sostituito dalle schede della cartella. Da qui in poi ogni modifica viene salvata subito nei file.`,
      "Apri dalla cartella"
    )
    if (ok) {
      await openFromFolder()
    }
    return
  }

  if (isExportFolder(folder)) {
    const ok = await ask(
      "Convertire questo export in cartella dati?",
      `${folder}\n\nQui c'è un progetto salvato come file .txt. Verrà convertito in una sottocartella per tipo con un file JSON per scheda, e poi aperto.\n\nPrima i .txt vengono copiati in una sottocartella "Backup export"; i .txt originali restano intatti. Il progetto attualmente aperto nell'app verrà sostituito.`,
      "Converti e apri"
    )
    if (!ok) {
      return
    }
    try {
      Loading.show(loadingSetup("Conversione dell'export..."))
      const report = importExportFolder(folder)
      Loading.hide()
      if (report.mismatches.length > 0) {
        quasar.notify({ type: "warning", timeout: 0, actions: [{ label: "OK", color: "white" }], message: `Numero di schede diverso dall'export per: ${report.mismatches.join(", ")}` })
      }
      await openFromFolder()
      quasar.notify({ type: "positive", message: `Export convertito: ${report.count} schede. Backup in "${path.basename(report.backupDir)}"` })
    }
    catch (e) {
      Loading.hide()
      quasar.notify({ type: "negative", timeout: 0, actions: [{ label: "OK", color: "white" }], message: `Conversione non riuscita: ${String(e)}` })
    }
    return
  }

  if (!projectExists) {
    quasar.notify({ type: "warning", timeout: 8000, message: "Questa cartella non contiene né una cartella dati né un export .txt, e non c'è un progetto aperto da scriverci." })
    return
  }

  const ok = await ask(
    "Collegare il progetto a questa cartella?",
    `${folder}\n\nOgni scheda verrà scritta come file JSON in una sottocartella per tipo (characters, chapters, ...). Gli altri file della cartella non vengono toccati. Da qui in poi ogni modifica viene salvata subito nei file e le modifiche fatte da fuori vengono ricaricate.`,
    "Collega"
  )
  if (!ok) {
    return
  }
  Loading.show(loadingSetup("Scrittura delle schede nella cartella..."))
  try {
    stopFileSync()
    const dbNames = (await retrieveAllBlueprints()).rows.map(row => row.id)
    const count = await exportAllToFolder(folder, dbNames)
    setLinkedFolder(folder)
    Loading.hide()
    await reloadProject(vueRouter, vueInstance)
    quasar.notify({ type: "positive", message: `Cartella dati collegata: ${count} schede scritte` })
  }
  catch (e) {
    Loading.hide()
    quasar.notify({ type: "negative", timeout: 0, actions: [{ label: "OK", color: "white" }], message: `Scrittura non riuscita: ${String(e)}` })
  }
}

/** Scollega la cartella: i file restano dove sono, l'app torna a usare solo il database interno */
export const unlinkDataFolder = async (quasar: QVueGlobals) => {
  const folder = getLinkedFolder()
  if (!folder) {
    return
  }
  const ok = await ask(
    "Scollegare la cartella dati?",
    `${folder}\n\nI file restano nella cartella, ma l'app smette di aggiornarli e di sorvegliarli.`,
    "Scollega"
  )
  if (!ok) {
    return
  }
  stopFileSync()
  setLinkedFolder(null)
  quasar.notify({ type: "info", message: "Cartella dati scollegata" })
}
