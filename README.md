# BOB by Kairos · Licitaciones públicas de construcción

**Equipo Kairos** · [Hack 2026 CChC](https://innovacion.cchc.cl/hack2026cchc) · 18 al 20 de diciembre de 2026 · Track 01 · **Agentes para el desarrollo del proyecto**

Una municipalidad necesita volver a licitar la limpieza de sus quebradas. ¿Qué cambió desde el último contrato? La pyme que estudia la propuesta se pregunta si tiene los equipos para cumplir y cuánto debe cobrar por cada viaje.

**KAI ayuda al municipio a preparar y publicar la Licitación. Bob ayuda a la empresa a decidir si participa, calcular sus precios y presentar la Oferta.** Los dos agentes de inteligencia artificial trabajan sobre las mismas condiciones publicadas, por voz o por texto. Cada parte conserva sus propios documentos, cálculos y decisiones.

[Ver el caso de Las Condes](#el-caso-de-las-condes) · [Probar sin instalar](#probar-sin-instalar) · [Ejecutar la demo](#ejecutar-la-demo) · [Explorar el código](#arquitectura) · [Ver fuentes](#evidencia-del-problema)

<table>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/agents/kai-white.png">
        <img src="public/agents/kai.png" height="76" alt="KAI">
      </picture>
      <br><strong>KAI · Comprador</strong>
    </td>
    <td width="50%" align="center">
      <img src="public/agents/bob.png" height="76" alt="Bob con casco de construcción">
      <br><strong>Bob · Proveedor</strong>
    </td>
  </tr>
  <tr>
    <td valign="top">El equipo de Abastecimiento recupera antecedentes, prepara Bases y Anexos, contrasta presupuestos y resuelve observaciones con las áreas técnica, legal y financiera.</td>
    <td valign="top">El equipo de propuestas contrasta la Licitación con su experiencia y maquinaria, calcula insumos por Partida y revisa los riesgos antes de comprometer un precio.</td>
  </tr>
</table>

**Estado del proyecto** · El prototipo permite completar el proceso hasta que el Comprador recibe la Oferta. La publicación y el envío ocurren dentro de la plataforma. La conexión con Mercado Público y la evaluación de ofertas recibidas son parte de la [siguiente etapa](#siguiente-etapa).

<table>
  <tr>
    <td width="78%"><a href="docs/img/inicio-escritorio.png"><img src="docs/img/inicio-escritorio.png" width="100%" alt="Inicio de sesión en escritorio. Los personajes del municipio y la constructora se dan la mano frente a un plano y una grúa."></a></td>
    <td width="22%"><a href="docs/img/inicio-movil.png"><img src="docs/img/inicio-movil.png" width="100%" alt="Inicio de sesión en celular con el formulario sobre la obra terminada."></a></td>
  </tr>
  <tr>
    <td align="center">Inicio de sesión en escritorio</td>
    <td align="center">En celular</td>
  </tr>
</table>

## El desafío

Al licitar un servicio por segunda vez, el municipio necesita saber qué puede reutilizar y qué debe corregir. Una fecha antigua, una cantidad distinta en dos anexos o una garantía mal descrita pueden obligar a revisar todo el expediente.

En el municipio, Abastecimiento cruza documentos extensos, actualiza montos y coordina respuestas de distintas áreas. En la constructora, el equipo de propuestas interpreta esos requisitos, calcula cantidades de obra, cotiza materiales y prepara documentos sin saber si se adjudicará el trabajo. Una omisión puede dejar fuera una Oferta. Una cantidad mal calculada puede consumir el margen de la obra. Para una pyme, participar también significa quitar horas a otros proyectos.

El desafío que elegimos es **detectar esas diferencias mientras todavía se pueden corregir** y dejar constancia de la evidencia que respalda cada decisión. Si el proceso debe repetirse, tanto el municipio como las empresas pierden trabajo y la comunidad espera más por el servicio.

## Evidencia del problema

| Qué se observó en Chile | Fuente y alcance |
| --- | --- |
| **1.912 de 6.282** licitaciones públicas de construcción quedaron desiertas, un **30,44 %**. | [Estudio de la Universidad de Talca recogido por La Tercera](https://www.latercera.com/pulso/noticia/el-30-de-las-licitaciones-publicas-en-el-sector-construccion-se-declararon-desiertas-entre-enero-y-julio-de-2023/NPNDRVXDOJHQZCGVM2T3X4U6JE/), enero a julio de 2023. |
| La mediana de tiempo declarado fue de **55 horas por licitación**. El percentil 75 llegó a **240 horas**. | [Fiscalía Nacional Económica, 2020, tabla 10](https://www.fne.gob.cl/wp-content/uploads/2020/11/Informe-Final-EM05.pdf#page=169). La encuesta cubre el proceso de compra completo. |
| Cerca del **20 %** de las licitaciones presentaba diferencias entre los datos registrados y los documentos adjuntos. | [Fiscalía Nacional Económica, resumen ejecutivo](https://www.fne.gob.cl/wp-content/uploads/2020/11/Informe-Final-EM05.pdf#page=15). |
| En obras públicas, el **47,5 %** de los procesos de compra superó el plazo previsto. En municipios, la proporción fue de **41,8 %**. | [Diagnóstico publicado por CENIA en octubre de 2026][cenia]. Son dos grupos distintos. |
| La evaluación y la adjudicación originaron el **62 %** de los litigios de compras públicas entre 2010 y 2024. | [CENIA][cenia]. El estudio abarca las compras públicas de todos los sectores. |

[cenia]: https://cenia.cl/2026/10/09/cenia-se-adjudica-proyecto-fondef-para-apoyar-con-inteligencia-artificial-la-evaluacion-de-licitaciones-publicas-junto-al-serviu-metropolitano/

### Qué encontramos en las municipalidades

En el análisis del equipo sobre [datos abiertos de ChileCompra](https://datos-abiertos.chilecompra.cl/), **39.983** licitaciones públicas municipales publicadas en 2025 recibieron al menos una oferta. El **13,8 %** quedó desierta y el **2,9 %** fue revocada. Entre los **1.613** procesos del tramo LR, de mayor monto, ambas situaciones sumaron **24,7 %**.

<details>
<summary>Cómo se calculó y qué límites tiene la comparación</summary>

El equipo agrupó los registros de las descargas mensuales por código de licitación para contar una sola vez cada proceso, aunque tuviera varias líneas u ofertas. Filtró el sector municipal y los tipos L1, LE, LP, LQ y LR. Usó los estados disponibles a mediados de abril de 2026. En el tramo LR, correspondiente a licitaciones desde 5.000 UTM, el 17,7 % quedó desierta y el 7,0 % fue revocada.

La muestra municipal incluye todos los rubros y excluye los llamados sin oferentes. Los porcentajes son cálculos del equipo sobre esa muestra. El estudio de construcción tiene otro período y otro universo.

</details>

Estas cifras dimensionan el problema. Por sí solas no explican por qué quedó desierta una Licitación ni cuánto podría ahorrar la plataforma.

## El caso de Las Condes

La demostración recrea la **limpieza de quebradas de la comuna de Las Condes** a partir del proceso `2345-96-LR26`. El [expediente de prueba](src/tenders/demo-previous.ts), las [cotizaciones](tests/las-condes-prices.ts) y la [empresa](src/offers/demo-company.ts) usan datos sintéticos. Los montos del ejercicio no corresponden a una adjudicación real.

### 1. El municipio prepara la Licitación con KAI

1. **Reconstruir el caso.** KAI lee las Bases administrativas y técnicas, los Anexos y el acta de adjudicación anterior. Reúne en una Ficha las Partidas, cantidades, plazos y antecedentes. La persona puede volver a la página citada y corregir lo que se leyó.
2. **Definir qué cambia.** KAI pregunta por las condiciones del nuevo llamado y distingue el monto estimado del contrato anterior, el adjudicado y el nuevo Presupuesto disponible. Registra lo que falta como un Pendiente con un responsable.
3. **Preparar el expediente.** KAI ayuda a redactar Bases y Anexos, propone criterios de evaluación y contrasta precios anteriores. El equipo revisa el análisis de precios unitarios (APU), las fechas, las garantías, las multas y la pauta de evaluación.
4. **Publicar.** En **Ficha → Revisión final**, el Comprador revisa las observaciones, puede descargar las Bases y Anexos en Word y confirma el monto. Solo entonces, si cumple los demás requisitos, puede elegir **Publicar Licitación**. Cambiar el monto exige confirmarlo de nuevo.

### 2. La constructora prepara la Oferta con Bob

1. **Decidir si participar.** El Proveedor elige la Licitación. Bob compara los requisitos con la Ficha de empresa, revisa la viabilidad legal, técnica y financiera e identifica antecedentes que faltan.
2. **Calcular el costo.** Para la cubicación, Bob usa las cantidades publicadas y los rendimientos de la empresa. Por ejemplo, para transportar **3.200 m³** de residuos a **0,03 horas de camión por m³**, la empresa debe presupuestar **96 horas de camión**. El Proveedor revisa los supuestos y confirma sus precios.
3. **Completar el formato exigido.** Bob prepara las secciones técnicas, los Anexos y los precios por Partida. Cada respuesta conserva el campo y el criterio que publicó el municipio.
4. **Revisar antes de enviar.** Una revisión busca causas de inadmisibilidad desde la perspectiva de la comisión. Otra advierte riesgos de costo, margen y ejecución para la empresa. Ambas son privadas. Si cambia la Oferta, hay que repetirlas.
5. **Enviar.** La persona revisa los hallazgos, reconoce los de admisibilidad y decide si envía. Reconocer una observación deja constancia de su lectura. El riesgo puede seguir vigente.

### 3. El municipio recibe la Oferta

En **Ofertas recibidas**, el Comprador ve la propuesta enviada con sus Anexos, respuestas técnicas, precios y total. La versión enviada queda fija. La [prueba de extremo a extremo](e2e/las-condes-journey.spec.ts) comprueba que llega al dueño de la misma Licitación que eligió el Proveedor.

| Momento | Información que cruza entre las partes | Información que se mantiene privada |
| --- | --- | --- |
| Publicación | Ficha pública, Presupuesto disponible, Partidas, requisitos, criterios, Bases y Anexos publicados. | Documentos previos del municipio, presupuesto referencial interno, APU, observaciones y visaciones. |
| Envío | La Oferta que la empresa decidió entregar. | Ficha interna de la empresa, análisis de viabilidad, desglose del APU, márgenes y revisiones. |

### Transparencia y control humano

KAI incluye [controles de Recompra](src/tenders/repurchase-controls.ts) y [reglas de revisión](src/tenders/norm.ts) sobre plazos, garantías, ponderaciones y contradicciones. Por ejemplo, una pauta que no suma 100 % exige corregir los pesos antes de publicar. Una referencia a una norma anterior requiere revisar qué versión aplica al nuevo llamado.

Las observaciones orientan la revisión de requisitos específicos de la [Ley N.º 19.886](https://www.bcn.cl/leychile/navegar?idNorma=213004) y del [D.S. N.º 661 de 2024](https://www.bcn.cl/leychile/Navegar?idNorma=1209290). El equipo responsable verifica las fuentes, las excepciones y la normativa vigente. Algunos umbrales son provisionales. **El prototipo no certifica cumplimiento legal.** El objetivo es que las personas puedan justificar sus decisiones de acuerdo con las [buenas prácticas de ChileCompra](https://www.chilecompra.cl/buenas-practicas-en-compras-publicas/).

## Impacto esperado

En un piloto compararíamos expedientes de complejidad similar preparados con el proceso habitual y con KAI y Bob. Registraríamos el tiempo activo de las personas, los errores detectados y los que pasan a la siguiente etapa.

| Para quién | Qué cambiaría | Cómo lo mediríamos |
| --- | --- | --- |
| Abastecimiento y equipos técnicos | Recuperar antecedentes y detectar contradicciones antes de publicar. | Horas hasta tener Bases revisadas, correcciones posteriores y consultas por ambigüedad. |
| Constructoras y pymes | Decidir antes si conviene participar y evitar omisiones en la Oferta. | Horas por propuesta, campos obligatorios omitidos y ofertas inadmisibles por errores de forma. |
| Empresas que ejecutan la obra | Revisar consumos, costos y márgenes antes de fijar precios. | Diferencias entre cantidades estimadas y ejecutadas y entre costo presupuestado y real. |
| Estado y ciudadanía | Facilitar la competencia y reducir repeticiones que postergan servicios. | Oferentes admisibles por proceso, participación de pymes, llamados repetidos y días hasta la adjudicación. |

Aún no hemos medido el ahorro en un piloto. Para evaluar si el tiempo recuperado mejora la participación, también compararíamos cuántas pymes llegan a presentar una Oferta admisible.

## Siguiente etapa

- **Validar con equipos reales.** Probar con municipalidades y constructoras, medir los resultados anteriores y ampliar los casos a otras categorías de obras y servicios.
- **Consultar Mercado Público y otros sistemas del Estado.** Recuperar licitaciones, adjudicaciones y precios históricos con su fuente y fecha. Usar esos antecedentes para reconocer errores recurrentes y mejorar plantillas por categoría a medida que se acumulen casos validados.
- **Apoyar la evaluación de ofertas recibidas.** KAI podría verificar admisibilidad y comparar las propuestas técnicas y económicas con los criterios y ponderaciones publicados. La recomendación de la oferta más conveniente para el Estado mostraría cada puntaje, su cálculo y la evidencia documental. La comisión revisaría el análisis y la autoridad competente decidiría la adjudicación.

## Probar sin instalar

Descarga los ejemplos de [KAI](examples/workspaces/Kai.html) y [Bob](examples/workspaces/Bob.html) con **Download raw file** en GitHub. Abre los archivos HTML en el navegador. Son recorridos interactivos independientes con datos de ejemplo. Al recargar se reinician. Para que una cuenta reciba lo que envía la otra, ejecuta la aplicación local.

## Ejecutar la demo

El **modo de prueba** (`AGENT_MODE=demo`) usa respuestas programadas y permite recorrer el flujo por texto sin claves de servicios externos. El **modo en vivo** (`AGENT_MODE=live`) ejecuta las instrucciones de los agentes con un modelo real. La voz y la lectura de escaneos requieren servicios adicionales.

### Preparar el entorno local

Necesitas Git, Node.js 24 o 26, npm y PostgreSQL. La configuración de Docker Compose usa PostgreSQL 17 en `127.0.0.1:55432`. Trabaja con una base vacía y datos de prueba.

```sh
git clone https://github.com/hack-cchc-2026/kairos.git
cd kairos
npm ci
```

En una terminal compatible con `sh`, genera la configuración local una vez. El comando crea secretos para la base de datos y la firma de sesiones. Conserva cualquier `.env` existente.

```sh
test ! -e .env && node --input-type=module <<'JS'
import { randomBytes } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
const env = readFileSync(".env.example", "utf8")
  .replaceAll("replace_with_random_hex", randomBytes(24).toString("hex"))
  .replace("BETTER_AUTH_SECRET=", "BETTER_AUTH_SECRET=" + randomBytes(32).toString("hex"))
writeFileSync(".env", env, { flag: "wx", mode: 0o600 })
JS
```

Si ya tienes PostgreSQL local, ajusta `DATABASE_URL` en `.env` y omite la línea de Docker. Ejecuta las migraciones también después de actualizar la aplicación.

```sh
docker compose up -d --wait db
npm run db:migrate
npm run dev
```

Abre [localhost:3000](http://localhost:3000) en dos perfiles distintos del navegador. La dirección debe coincidir con `BETTER_AUTH_URL`. Elige **Crear cuenta** y registra una cuenta de **Comprador** y otra de **Proveedor** con correos de prueba distintos. Cada cuenta conserva su rol. Al iniciar sesión verás **Mis licitaciones**.

<a name="hosted-demo-accounts"></a>

El [registro local](src/server/sign-up.ts) solo se habilita en `localhost`, `127.0.0.1` o `[::1]`. En una demo alojada, el operador [habilita las cuentas por separado](docs/adr/0090-hosted-demo-has-two-operator-provisioned-accounts.md) y la portada solo ofrece **Iniciar sesión**. Mantén los accesos, las claves de servicios y los archivos reales fuera del repositorio.

### Recorrido corto con una Licitación publicada

En otra terminal, desde la raíz del proyecto, reemplaza los dos correos de ejemplo por los de las cuentas que acabas de crear. El segundo comando carga una empresa de ejemplo y reemplaza la Ficha del Proveedor indicado.

```sh
npm run db:seed -- comprador@example.test
npm run db:seed:company -- proveedor@example.test
```

1. Guarda el identificador que imprime el primer comando. La Licitación se llama **Servicio de limpieza de quebradas (demo de entrega)**. Sin el correo, el comando crea un caso distinto cuyo dueño es un Comprador sintético.
2. En la cuenta de Proveedor, abre **Cuenta → Licitaciones**. Si el caso no aparece, borra el filtro **Región** y pulsa **Filtrar**. Busca el identificador y elige **Preparar oferta**.
3. Lee la recomendación de Bob. Copia el mensaje completo, incluidos los separadores.

   `Prepara todas las partidas. 0,02 horas de camión por m2; 0,03 horas de camión por m3; 1 hora de camión por un.`
4. En **Oferta**, completa el plazo de inicio y la aceptación de las Bases. Pulsa **Guardar anexos**. Escribe un plan de seguridad y pulsa **Guardar oferta técnica**. Al **Confirmar precios**, el ejemplo muestra un total de **130.910.000 CLP**.
5. Elige **Pedir ambas revisiones**. En este ejemplo, responder «No» a **Acepta las bases** permite ver una alerta de admisibilidad. Antes de enviar, corrige los datos y solicita las revisiones nuevamente si editaste la Oferta.
6. Lee y reconoce los hallazgos de admisibilidad vigentes. Pulsa **Enviar oferta**. En la cuenta de Comprador, abre **Cuenta → Ofertas recibidas** y comprueba los precios y Anexos.

La [carga de ejemplo](scripts/seed-demo.ts) reutiliza el mismo identificador para el mismo Comprador. Si vuelves a elegir el mismo caso con esa cuenta, se abre la Oferta existente. Para practicar otro envío usa otra publicación o una cuenta de Proveedor de prueba distinta.

### Recorrido completo desde cuatro PDF

Con el servidor en ejecución y la base local aislada, abre otra terminal. Playwright crea cuentas temporales, carga los PDF, revisa las condiciones de publicación, descarga el Word y comprueba la entrega entre ambas sesiones.

```sh
npx playwright install chromium
npm run e2e -- e2e/las-condes-journey.spec.ts --workers=1
```

Agrega `--headed` al último comando para ver el recorrido. La prueba termina cuando el Comprador ve la Oferta del Proveedor en la Licitación que acaba de publicar. El [guion completo](e2e/las-condes-journey.spec.ts) incluye los mensajes, precios, cláusulas y decisiones de este caso.

<details>
<summary>Probar la reconstrucción manualmente con los mismos archivos</summary>

En la raíz del proyecto, genera los documentos en una carpeta temporal. El primer comando de Node imprime la ruta de la carpeta con los cuatro PDF. El segundo guarda ahí las dos cotizaciones y el plan de precios.

```sh
caso="$(mktemp -d)"
node --import tsx scripts/previous-tender-pdfs.ts "$caso"
node --import tsx --input-type=module - "$caso" <<'JS'
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { lasCondesPriceUploads } from "./tests/las-condes-prices.ts"
for (const { name, buffer } of lasCondesPriceUploads()) {
  writeFileSync(join(process.argv[2], name), buffer, { flag: "wx" })
}
JS
```

1. Con la sesión de Comprador iniciada, abre [una conversación vacía](http://localhost:3000/chat?new=1). Es el acceso que usa la prueba. En una cuenta nueva, **Crear nueva licitación** está deshabilitado en el menú de la demo.
2. Adjunta las Bases administrativas, las Bases técnicas y los Anexos. Envía «Recompra de la licitación 2345-96-LR26.».
3. Adjunta el acta en un segundo mensaje con «Te adjunto el acta de adjudicación.». Abre **Ficha** y revisa las cuatro Partidas.
4. Contrasta las cifras con el expediente de prueba. Envía «Confirmo los montos: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.». Pide «Termina las Bases y los Anexos.».
5. Adjunta `apu.txt`, `oferta-A.txt` y `oferta-B.txt` con «Revisa los precios de las Partidas.». Confirma cada precio por separado. Por ejemplo, escribe `APU precio camion 120000`. Para seguir hasta la publicación usa las decisiones del [guion de Las Condes](e2e/las-condes-journey.spec.ts).
6. Para una nueva Recompra, abre **Cuenta → Nueva licitación → Crear a partir de existente**. Selecciona el caso registrado para iniciar la entrevista sobre 2027. KAI reutiliza las páginas de tu cuenta sin volver a procesar los PDF.

</details>

## Arquitectura

Los dos agentes comparten el motor de conversación. El servidor elige el perfil según la sesión y valida qué herramientas puede usar cada participante. La persona puede escribir, hablar, consultar las fuentes y editar documentos con historial de versiones.

| Componente | Responsabilidad | Dónde verlo |
| --- | --- | --- |
| Next.js, React y Univer Docs | Inicio de sesión, plan de trabajo, conversación, documentos y edición. | [Interfaz](DESIGN.md) · [Espacio de trabajo](src/app/chat/workspace.tsx) |
| Better Auth, Hono y Zod | Identidad, permisos, validación y entrega progresiva de las respuestas. | [Autenticación](src/auth.ts) · [API](src/server/api.ts) · [Cliente](src/app/chat/network.ts) |
| Motor de agentes | Carga perfiles, limita llamadas, delega tareas y valida citas. | [Motor](src/server/agent.ts) · [Perfiles](src/profile/index.ts) · [Roles](src/shared/agents.ts) |
| Reglas del proceso | Verifican los requisitos de publicación y el formato de la Oferta independientemente del modelo. | [Licitación](src/tenders/rules.ts) · [Oferta](src/offers/rules.ts) |
| PostgreSQL y Drizzle | Guardan conversaciones, páginas, revisiones y entregas. Los esquemas `public`, `kai` y `bob` separan los datos compartidos de los de cada rol. | [Esquema](src/server/schema.ts) · [Migraciones](drizzle/) · [Reglas de escritura](docs/adr/0018-tender-and-offer-parts-and-publishing-rules.md) |

<a name="agents-and-subagents"></a>

### Quién hace cada tarea

- [KAI](src/profile/kai/instructions.md) coordina cuatro especialidades. `history-analyst` reconstruye antecedentes, `budget-estimator` prepara costos y cronograma, `bases-writer` redacta y `consistency-reviewer` registra hallazgos.
- [Bob](src/profile/bob/instructions.md) organiza el trabajo legal, financiero y técnico con `legal-analyst`, `financial-analyst` y `technical-analyst`. `buyer-advocate` y `bidder-advocate` realizan las dos revisiones privadas de la empresa.

Solo KAI y Bob conversan con la persona. Cada subagente recibe una tarea acotada, tiene [permisos de escritura explícitos](src/shared/writers.ts) y devuelve su resultado al agente que lo convocó. El servidor verifica las citas contra el texto de la página autorizada. El servidor obtiene la identidad de la sesión y limita los permisos por rol. Las instrucciones que aparecen en un archivo no conceden permisos.

En el espacio de trabajo, **Actividad** muestra cambios guardados y **Progreso** aparece durante una respuesta. El editor guarda versiones del Borrador. Desde **Cuenta → Memoria** puedes activar o borrar notas para futuras conversaciones. Desde el décimo intercambio, el agente recibe un resumen de los mensajes antiguos y los últimos ocho intercambios completos de esa conversación. Para validar un detalle, vuelve al mensaje o a la página original.

## Configuración y operación

Consulta las variables en [`.env.example`](.env.example). Activa solo los servicios que necesites y reinicia el servidor tras cambiar la configuración. Las claves se configuran en el servidor. Para probar, usa datos sintéticos y una base de datos local aislada.

<a name="live-mode-and-spending-cap"></a>

### Modo en vivo y costos

Configura `AGENT_MODE=live`, `OPENAI_API_KEY`, un `OPENAI_MODEL` compatible con herramientas y los precios por millón de tokens en `OPENAI_INPUT_USD_PER_MTOK` y `OPENAI_OUTPUT_USD_PER_MTOK`. El servidor rechaza turnos si falta la configuración necesaria. `OPENAI_BASE_URL` permite usar un proveedor compatible de confianza. El perfil de [Astra](docs/adr/0096-astra-uses-responses-with-medium-reasoning.md) usa Responses con `store: false`.

El proveedor recibe los mensajes, borradores y fragmentos seleccionados para el turno. `SPEND_CAP_USD` limita el gasto estimado compartido por la base, con un valor inicial de 100 USD. Se comprueba antes de cada llamada. Las llamadas en curso pueden superar el saldo restante y los precios reales pueden variar. Si se interrumpe la conexión, recarga la conversación antes de repetir una solicitud. Una nueva solicitud puede generar otro cobro.

<a name="configure-speech"></a>

### Voz y texto en la misma conversación

Elige **Hablar con KAI** o **Hablar con Bob** y autoriza el micrófono. La ruta `/voz` abre una conversación con el micrófono apagado. La voz necesita un navegador con Web Locks y HTTPS fuera del entorno local. Al ocultar la pestaña o elegir **Terminar**, se cierra la llamada. Una solicitud ya enviada sigue en curso.

- **Transcripción y lectura.** Configura `ELEVENLABS_API_KEY` y deja vacíos ambos identificadores de agente. Scribe Realtime pausa la escucha mientras el agente trabaja y durante la reproducción.
- **Conversación con Realtime Mini.** Configura además `ELEVENLABS_KAI_REALTIME_AGENT_ID` para [KAI](agent_configs/kai.json) y `ELEVENLABS_REALTIME_AGENT_ID` para [Bob](agent_configs/bob.json). Deben ser agentes privados distintos. Puedes interrumpir, consultar el avance o dejar otra instrucción en espera mientras se completa la anterior.

El chat conserva las solicitudes de trabajo y las respuestas. En el modo conversacional, ElevenLabs procesa audio, etiquetas de actividad y un extracto de la respuesta que puede incluir texto de documentos. La voz tiene un costo separado, incluso en modo de prueba. Consulta el [diseño de la llamada](docs/adr/0178-voice-during-a-turn.md) y verifica los perfiles configurados con `node --test tests/voice-profile.mjs`.

<a name="compare-previous-offers"></a>

### Comparar precios anteriores

Tras registrar una Recompra, carga `apu.txt` junto con las ofertas autorizadas. El [ejemplo de Las Condes](tests/las-condes-prices.ts) genera el plan, las recetas por Partida y dos ofertas. Cada archivo de precios contiene un objeto JSON por página. El comparador requiere ese formato estructurado.

KAI contrasta familia, especificación, unidad, alcance y condiciones de cada Insumo. Si no hay un antecedente comparable, el modo en vivo puede consultar un catálogo público HTTPS configurado con `KAI_PRICE_CATALOG_URL`. Cada registro contiene esos cinco campos, `amount` en pesos y `url` de respaldo. La aplicación descarga el catálogo y compara localmente. Si falta respaldo, deja el precio pendiente. Consulta las [reglas para comparar precios](docs/adr/0039-buyer-price-evidence.md).

<details>
<summary>Ejemplo mínimo de una oferta anterior</summary>

Registra la Recompra del proceso `123-1-LR25`. Adjunta los siguientes dos archivos y envía «Revisa los precios de la mano de obra».

**`apu.txt`**

```json
{
  "process": "123-1-LR25",
  "authorized": [{ "bidder": "A", "file": "A.txt" }],
  "supplies": [
    {
      "id": "jornal",
      "family": "mano de obra",
      "specification": "ayudante",
      "unit": "jornada",
      "scope": "8 h",
      "conditions": "día"
    }
  ]
}
```

**`A.txt`**

```json
{
  "process": "123-1-LR25",
  "bidder": "A",
  "date": "2026-05-07",
  "quotes": [
    {
      "family": "mano de obra",
      "specification": "ayudante",
      "unit": "jornada",
      "scope": "8 h",
      "conditions": "día",
      "amount": 42000
    }
  ]
}
```

Envía `APU precio jornal 42000` para confirmar el monto. Para corregirlo, cambia el valor en pesos enteros sin separadores. Para calcular un APU, vincula cada Insumo con su Partida mediante `use.itemId` e indica el consumo por unidad. Usa `budgetScope` solo cuando conozcas qué Partidas cubre el presupuesto.

</details>

<a name="private-originals"></a>

### Archivos y originales privados

La demo lee TXT en UTF-8 y PDF con capa de texto. Por defecto conserva el texto extraído y usa [búsqueda en español con PostgreSQL](docs/adr/0017-attachment-pages-searched-in-postgresql.md). Para escaneos con KAI en modo en vivo, configura `REDUCTO_API_KEY` y `REDUCTO_USD_PER_PAGE`. Los PDF que requieren reconocimiento óptico pueden enviarse al proveedor y generar cargos.

Para conservar los originales nuevos, configura `OBJECT_STORAGE_PROVIDER=s3`, `BUCKET`, `ENDPOINT` con HTTPS, `REGION`, `ACCESS_KEY_ID` y `SECRET_ACCESS_KEY` en un almacenamiento privado. Una configuración incompleta impide la carga. Si el archivo se cargó antes de activar el almacenamiento, solo podrás consultar su texto.

Abre el PDF desde **Antecedentes** en KAI o **Mi oferta** en Bob. En una Licitación reutilizada, el nombre del PDF abre el original y otra entrada abre la copia editable. Para volver a procesar el archivo, regresa a la conversación de origen. El [visor privado](docs/adr/0115-view-original-pdfs.md) y el [acceso desde una copia](docs/adr/0184-pdf-source-for-reused-tenders.md) comprueban los permisos. Si el navegador no muestra el PDF, usa **Descargar original**. Volver a procesar un documento puede generar otro cobro.

<a name="diagnose-a-failed-scan"></a>

<details>
<summary>Diagnosticar una carga o un escaneo fallido</summary>

Busca en el chat el código entre corchetes. Un turno puede fallar después de iniciar la transmisión con HTTP 200. Contrasta `code` y `runId` con `runs.error_code` o con el registro del turno.

| Código | Qué revisar |
| --- | --- |
| `OCR_CONFIG`, `OCR_BUDGET` | Modo en vivo, clave del proveedor, precio por página y saldo. |
| `OCR_UPLOAD_HTTP_<status>`, `OCR_PARSE_HTTP_<status>` | Estado HTTP del proveedor. Si es 429, verifica los límites antes de volver a intentar. |
| `OCR_UPLOAD_NETWORK`, `OCR_PARSE_NETWORK` | Conectividad del servidor con el proveedor. |
| `OCR_UPLOAD_RESPONSE`, `OCR_PARSE_RESPONSE` | Estructura de la respuesta. |
| `OCR_PAGE_COUNT`, `OCR_PAGE_INDEX`, `OCR_PAGE_EMPTY` | Cantidad, numeración y contenido legible de las páginas. |
| `OCR_TABLE`, `OCR_TEXT` | Estructura de la tabla o validación del texto extraído. |
| `OCR_TIMEOUT`, `OCR_CANCELLED` | Plazo del turno o cancelación. |
| `OCR_SAVE`, `ORIGINAL_SAVE` | Estado del turno y escritura en la base. |
| `ORIGINAL_CONFIG`, `ORIGINAL_WRITE`, `ORIGINAL_READ`, `ORIGINAL_INTEGRITY` | Configuración, permisos e integridad del archivo guardado. |

Usa un almacenamiento exclusivo de prueba para `npm run e2e -- e2e/originals.spec.ts --workers=1`. Los objetos sin referencia tras un fallo requieren una política de limpieza y respaldo.

</details>

<a name="configure-profile-limits"></a>

### Límites de ejecución

Los perfiles de [KAI](src/profile/kai/index.ts) y [Bob](src/profile/bob/index.ts) se validan [al iniciar](src/profile/limits.ts). Cada subagente tiene sus propios límites de llamadas y comparte el plazo del turno y el presupuesto.

| Límite | Valor por agente |
| --- | --- |
| Adjuntos por turno | 3 archivos de hasta 20 MiB cada uno |
| Documento | Hasta 200 páginas por PDF y 1.000.000 de caracteres extraídos por archivo |
| Mensaje y lectura | 8.000 caracteres por mensaje y hasta 8.000 por lectura de página |
| Llamadas del agente principal | Hasta 12 al modelo y 24 a herramientas por turno |
| Duración y salida | 4 minutos por turno y hasta 4.096 tokens de salida solicitados por llamada |

<a name="inspect-a-turn-in-posthog"></a>
<a name="server-logs"></a>

### Observabilidad y diagnóstico

Configura `POSTHOG_REGION` con `us` o `eu` y `POSTHOG_PROJECT_TOKEN` para habilitar trazas y registros del servidor. Si falta uno, ambos quedan desactivados. Busca `kai.turn` o `bob.turn` en **AI observability → Traces** por identificador de ejecución. En **Logs**, filtra el servicio `bob-platform` por `agent_turn` y `run_id`. Las demás solicitudes de Hono se registran como `http_request`.

La [telemetría](src/server/trace.ts) permite revisar tiempos, herramientas, delegaciones, éxito y consumo disponible. Excluye mensajes, archivos, respuestas y datos de cuenta. Puede perderse si se interrumpe el proceso. La base de datos conserva el registro de costos.

## Verificación

| Comando | Qué comprueba |
| --- | --- |
| `npm run check` | Tipos, ESLint, pruebas unitarias y compilación de producción. |
| `npm run test:postgres` | Reglas de persistencia y aislamiento. Requiere permiso para crear y eliminar una base temporal en un servidor local. |
| `npm run smoke` | Sesiones, roles, reintentos y versiones con la aplicación en modo de prueba. |
| `npm run e2e -- e2e/delivery.spec.ts --workers=1` | Revisión de la Oferta y recepción por el Comprador con Playwright. |
| `npm run e2e -- e2e/las-condes-journey.spec.ts --workers=1` | Proceso completo con documentos y dos cuentas. |
| `npm run evals` y `npm run evals:postgres` | Casos de regresión sin modelo y casos con persistencia, respectivamente. |
| `npm run coverage` | Cobertura de pruebas con V8. |

Las pruebas de navegador necesitan la aplicación en ejecución y crean datos. Usa una base aislada. Los comandos `npm run live` y `npm run live:cases` ejercitan un proveedor configurado y pueden generar cobros. Revisa [los casos en vivo](tests/live-cases.mjs) antes de ejecutarlos. Una prueba con el simulador acredita el recorrido de la aplicación. La calidad del modelo requiere una evaluación aparte.

La plataforma está preparada para desarrollo local y demostraciones con acceso restringido. Antes de ampliar el acceso hay que definir recuperación de cuentas, cuotas por persona, retención y borrado de archivos y operación de los servicios externos.

[Glosario](GLOSSARY.md) · [Decisiones de arquitectura](docs/adr/index.md) · [Interfaz](DESIGN.md) · [Historial de cambios](CHANGELOG.md)
