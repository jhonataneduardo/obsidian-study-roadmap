# Study Roadmap — Design

Plugin do Obsidian para organizar estudos em roadmaps (canvas) por área, com time tracker por etapa.

## Base

- **Nome / id:** "Study Roadmap" / `study-roadmap`
- **Escopo:** uso pessoal, desktop-only (`isDesktopOnly: true`), UI em inglês, código pronto para publicar depois.
- **Stack:** TypeScript + `obsidian-sample-plugin` (esbuild), Svelte no painel, Vitest para lógica pura, vault de dev com Hot Reload. Git local.

## Modelo

- **Área** = pasta + `.canvas` sob a pasta raiz (padrão `Roadmaps/`). Ex.: `Roadmaps/Backend/Backend.canvas`.
  - A área de uma etapa é definida **pela pasta da nota**. Se a nota aparecer em outro canvas, lá é só exibição.
  - Nota que vive **fora** de qualquer área e é colocada num canvas de área conta para a área desse canvas.
- **Etapa** = nota `.md` colocada no canvas como *file node*. Frontmatter:

  ```yaml
  roadmap-id: 3f2a…        # UUID estável (sobrevive a renomear/mover)
  status: todo             # todo | doing | done | review
  time-spent: 5400         # segundos; cache derivado do log
  estimate: 10h            # opcional
  ```

- Cards de texto e setas são **apenas visuais** no MVP.

## Canvas

- Abordagem **híbrida**: arquivos `.canvas` nativos (JSON Canvas); o plugin **não** mexe no DOM/API interna do Canvas.
- Status é refletido na **cor nativa do nó** (`color` do JSON Canvas), sincronização **unidirecional frontmatter → canvas**. Mudança manual de cor é sobrescrita.

## Tempo

- Timer iniciar/pausar/parar, **um ativo por vez** (iniciar outro para o anterior).
- O timer persiste o **instante de início**; sobrevive a fechar/reabrir o Obsidian.
- **Pausar** fecha a sessão atual (etapa continua selecionada); retomar abre nova sessão.
- **Parar** fecha a sessão e limpa o timer, com nota opcional.
- **Lançamento manual** de sessões.
- Aviso de sessão longa (padrão 3h, configurável) com opção de corrigir o fim.
- Iniciar timer numa etapa `todo` → status vira `doing`. `done`/`review` são manuais.
- **Log:** `Roadmaps/.time-log/AAAA-MM.json`, um arquivo por mês.

  ```json
  { "id": "…", "stepId": "<roadmap-id>", "start": "2026-12-08T10:00:00-03:00",
    "end": "2026-12-08T11:30:00-03:00", "source": "timer", "note": "…" }
  ```

  - Horários em ISO com offset. A sessão vai para o arquivo do mês em que **começou**; sessões que cruzam meia-noite não são divididas.
- **Sobreposição:** lançamento manual (e edição de sessão) que cobre o horário de outra sessão abre um aviso listando-as, com "voltar" ou "salvar mesmo assim". Pontas que só se encostam não contam.
- Modal de histórico por etapa: editar início/fim/nota, apagar sessão. `time-spent` é recalculado após cada alteração.
- Sessões de notas apagadas **permanecem** no log e contam no total da área como "etapas removidas".
- **Registro de etapas:** `Roadmaps/.time-log/steps.json` mapeia `roadmap-id → { area, title }` (pasta da área + último título conhecido). Atualizado sempre que o plugin vê uma etapa (só grava se algo mudou) e quando uma pasta de área é renomeada. É o que permite atribuir à área, e nomear, o tempo de etapas cujas notas foram apagadas.

## UI

- **Painel lateral** (sidebar):
  1. Timer ativo (etapa, tempo corrido, controles)
  2. Etapas do canvas aberto: status, tempo, `time-spent / estimate`, clique para iniciar timer ou abrir nota
  3. Total da área + % de etapas `done`
  4. Botão de lançamento manual
- **Status bar** com o tempo do timer.
- **Comandos:** "New area" (cria pasta + `.canvas`), "New step" (cria nota com frontmatter, adiciona nó ao canvas aberto, à direita da última etapa), "Start timer…" (na nota aberta; num canvas, escolhe entre as etapas dele; fora, entre todas), "Pause / resume", "Stop", "Log study time manually…", "Open roadmap panel", "Resync all roadmaps".
- O painel acompanha o último canvas de área aberto (ou o da área da nota de etapa aberta).
- Notas arrastadas manualmente ao canvas são detectadas e o frontmatter faltante é completado.

## Configurações

- Pasta raiz (padrão `Roadmaps/`)
- Cor por status (cores 1–6 do canvas)
- Limite de sessão longa (padrão 3h)
- Formato de tempo (`1h 30m` ou `1:30`)

## Notas de implementação

- `minAppVersion` 1.7.2 (usa `getFileByPath`, `Modal.setTitle`).
- Todo arquivo de dados (log mensal, `steps.json`) que não puder ser lido **pausa** o recurso com aviso, em vez de ser sobrescrito.

## Riscos

1. ~~**Escrever no `.canvas` com ele aberto** pode conflitar com o autosave do Canvas.~~ **Resolvido (spike, 2026-12-08):** `vault.process` no `.canvas` aberto atualiza a view na hora, e uma edição feita pelo usuário durante a espera (mover nó) é preservada junto com a nova cor, inclusive após fechar/reabrir. → A sincronização de cor grava direto no arquivo via `vault.process`.

## Pós-MVP

- Destacar etapas "disponíveis" com base nas setas (anteriores `done`)
- Modo Pomodoro
- Relatório semanal / gráficos por área
- Metas semanais por área
- Comando para limpar sessões órfãs
