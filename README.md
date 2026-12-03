# New Fantasia Archive

A personal fork of [Fantasia Archive](https://github.com/vishiri/fantasia-archive-v1), the world-building database manager created by Vishiri (Elvanos).

## Why this fork

I'm a programmer who writes. I'm working on my first fantasy novel, set in a world called Polimorfeo, and I keep all of its world-building in Fantasia Archive. This fork exists because I wanted the tool to fit the way I work on the book, so I decided to adapt it myself.

The fork is developed with the help of AI: I describe what I need and work on the code together with an AI assistant (Claude), then review and use the result on my own project every day.

It is public in case other writers find it useful.

## What's different (planned)

- **Direct editing, no "Save project":** every document is stored as its own file in a folder you choose and saved automatically while you write. If a file changes on disk (from another device, a sync service or an external tool), the app reloads it, so everyone sees the same content.
- **Full-text search:** search inside descriptions and texts, not only names, opened with **Ctrl + Space**.
- **Keyboard navigation:** **Ctrl + T** jumps to the tree view, arrow keys move between sections, Tab moves through fields.
- **"Mentioned in":** at the bottom of every document, the list of documents that link to it.

This list will be updated as features land.

## Support

If you like this fork, you can buy me a coffee on Ko-fi: [ko-fi.com/terenceusai](https://ko-fi.com/terenceusai)

Please also consider supporting the original author of Fantasia Archive on [Patreon](https://www.patreon.com/vishiri).

## In italiano

Fork personale di Fantasia Archive, portato avanti da un programmatore che scrive. Lo uso per il mio primo romanzo fantasy e lo sviluppo con l'aiuto dell'intelligenza artificiale. Obiettivi: modifica diretta con salvataggio automatico su file, ricerca nel contenuto (Ctrl + Spazio), navigazione da tastiera (Ctrl + T per l'albero) e, in fondo a ogni scheda, l'elenco delle schede che la citano.

## License

Fantasia Archive is released under the GNU General Public License v3, and so is this fork. See [LICENSE.md](LICENSE.md). All credit for the original application goes to its author.

---

# Original README

## Fantasia Archive (fantasiaarchive)

A database manager for world building

## How to Install

### Install Node.JS

THIS PACKAGE IS OPTIMIZED FOR NODE 12.22.12

Simply install Node.JS for your system. You can get it straight from their site, or on Linux, install it through your package manager.

### Download the program

Click on the green code button above, and download the repository as a zip file. Extract the zip file and move the resulting fantasia-archive-master folder to your home directory.

### Install the dependencies

In the terminal, do the following:

```bash
cd fantasia-archive-master
npm install
```

### Optional: Start the app in development mode (hot-code reloading, error reporting, etc.)

If you don't know what's going on, skip this step.

```bash
npm run dev
```

### Build the app for production

Once again in the terminal, run the following:

```bash
npm run build
```

After it is complete, go to /dist/electron/Packaged and select the dmg or AppImage file there and run it. You have finished installing the program.

#### New object files go into

```
src\databaseManager\blueprints
```

#### Document configuration details can be found in the following file

```
I_Blueprint.ts
```

#### Customize the configuration

See [Configuring quasar.conf.js](https://quasar.dev/quasar-cli/quasar-conf-js).
