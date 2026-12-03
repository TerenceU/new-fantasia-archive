<template>
  <div>
    <q-dialog
      no-route-dismiss
      v-model="dialogModel"
      @before-hide="triggerDialogClose"
      @show="focusInput"
    >
      <q-card dark class="contentSearchPopup">

        <q-card-section class="q-pb-sm">
          <h6 class="text-center q-my-sm">Cerca nel contenuto</h6>
          <q-input
            ref="ref_contentSearch"
            v-model="query"
            dark
            filled
            dense
            clearable
            debounce="150"
            placeholder="Parole da cercare nei nomi e nei testi delle schede..."
            @keydown="onInputKeydown"
          >
            <template v-slot:prepend>
              <q-icon name="mdi-text-search" />
            </template>
          </q-input>
          <div class="contentSearchPopup__status text-cultured q-mt-xs">
            <template v-if="!query || query.trim() === ''">
              Maiuscole e accenti non contano. Più parole: devono esserci tutte. "Tra virgolette" per una frase esatta.
            </template>
            <template v-else-if="results.length === 0">
              Nessuna scheda contiene {{ query }}
            </template>
            <template v-else>
              {{ results.length === maxResults ? `I primi ${maxResults}` : results.length }} risultati · ↑ ↓ per scegliere, Invio per aprire
            </template>
          </div>
        </q-card-section>

        <q-card-section class="q-pt-none">
          <q-list dark class="contentSearchPopup__list" ref="ref_resultList">
            <q-item
              v-for="(result, index) in results"
              :key="result.doc._id"
              clickable
              dark
              :active="index === selectedIndex"
              active-class="contentSearchPopup__item--active"
              class="contentSearchPopup__item"
              :ref="`result_${index}`"
              @click="openResult(result)"
              @mouseenter="selectedIndex = index"
            >
              <q-item-section avatar>
                <q-icon
                  :style="`color: ${retrieveIconColor(result.doc)}`"
                  :name="(result.doc.isCategory) ? 'fas fa-folder-open' : result.doc.icon"
                />
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  <span class="isDeadIndicator" v-if="result.doc.isDead">† </span>
                  <span class="text-weight-medium">{{ stripTags(result.doc.label) }}</span>
                </q-item-label>
                <q-item-label caption class="text-cultured" v-html="result.doc.hierarchicalPath"></q-item-label>
                <q-item-label v-if="result.snippetHTML" class="contentSearchPopup__snippet">
                  <span class="contentSearchPopup__field">{{ result.fieldName }}:</span>
                  <span v-html="result.snippetHTML"></span>
                </q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </q-card-section>

      </q-card>
    </q-dialog>
  </div>
</template>

<script lang="ts">
import { Component, Watch } from "vue-property-decorator"
import DialogBase from "src/components/dialogs/_DialogBase"
import { buildSearchIndex, IndexedDocument, searchContent, SearchResult } from "src/scripts/search/contentSearch"

@Component
export default class ContentSearchDialog extends DialogBase {
  query = ""
  results: SearchResult[] = []
  selectedIndex = 0
  maxResults = 80
  searchIndex: IndexedDocument[] = []
  isCloseAbleViaKeybind = false

  @Watch("dialogTrigger")
  openDialog (val: string | false) {
    if (val) {
      if (this.SGET_getDialogsState) {
        return
      }
      this.SSET_setDialogState(true)
      this.dialogModel = true
      this.isCloseAbleViaKeybind = false

      // L'indice si ricostruisce a ogni apertura: le schede possono essere cambiate
      this.searchIndex = buildSearchIndex(this.SGET_allDocuments.docs, (type: string) => this.SGET_blueprint(type))
      this.runSearch()
    }
  }

  focusInput () {
    const input = this.$refs.ref_contentSearch as unknown as { focus: () => void, select: () => void }
    input.focus()
    input.select()
    // La stessa scorciatoia chiude la finestra solo dopo che si è aperta del tutto
    this.isCloseAbleViaKeybind = true
  }

  @Watch("query")
  runSearch () {
    this.results = searchContent(this.searchIndex, this.query || "")
    this.selectedIndex = 0
  }

  /**
   * La stessa scorciatoia che la apre chiude la finestra
   */
  @Watch("SGET_getCurrentKeyBindData", { deep: true })
  processKeyPush () {
    if (this.determineKeyBind("openContentSearch") && this.dialogModel && this.isCloseAbleViaKeybind) {
      this.dialogModel = false
      this.SSET_setDialogState(false)
    }
  }

  onInputKeydown (event: KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      this.moveSelection(1)
    }
    else if (event.key === "ArrowUp") {
      event.preventDefault()
      this.moveSelection(-1)
    }
    else if (event.key === "Enter") {
      event.preventDefault()
      const result = this.results[this.selectedIndex]
      if (result) {
        this.openResult(result)
      }
    }
  }

  moveSelection (step: number) {
    if (this.results.length === 0) {
      return
    }
    this.selectedIndex = (this.selectedIndex + step + this.results.length) % this.results.length
    this.$nextTick(() => {
      const refItem = this.$refs[`result_${this.selectedIndex}`] as unknown as { $el: HTMLElement }[] | undefined
      if (refItem && refItem[0]) {
        refItem[0].$el.scrollIntoView({ block: "nearest" })
      }
    })
  }

  openResult (result: SearchResult) {
    this.dialogModel = false
    this.openExistingDocumentRoute(result.doc)
  }
}
</script>

<style lang="scss">
.contentSearchPopup {
  width: 900px;
  // Quasar limita le finestre a 560px: qui serve spazio per gli estratti
  max-width: 90vw !important;

  &__status {
    font-size: 12px;
    opacity: 0.75;
    min-height: 18px;
  }

  &__list {
    max-height: 62vh;
    overflow-y: auto;
  }

  &__item {
    border-radius: 4px;
  }

  &__item--active {
    background-color: rgba(255, 255, 255, 0.08);
    color: inherit;
  }

  &__snippet {
    font-size: 13px;
    line-height: 1.45;
    opacity: 0.9;
    margin-top: 4px;

    mark {
      background-color: $primary;
      color: $dark;
      border-radius: 2px;
      padding: 0 2px;
    }
  }

  &__field {
    opacity: 0.6;
    margin-right: 4px;
  }
}
</style>
