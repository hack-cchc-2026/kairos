# BOB by Kairos · Licitaciones públicas de construcción

**Equipo Kairos** · [Hack 2026 CChC](https://innovacion.cchc.cl/hack2026cchc) · 18 al 20 de diciembre de 2026 · Track 01 · **Agentes para el desarrollo del proyecto**

Una municipalidad necesita volver a licitar la limpieza de sus quebradas. ¿Qué cambió desde el último contrato? La pyme que estudia la propuesta se pregunta si tiene los equipos para cumplir y cuánto debe cobrar por cada viaje.

**KAI ayuda al municipio a preparar y publicar la Licitación. Bob ayuda a la empresa a decidir si participa, calcular sus precios y presentar la Oferta.** Los dos agentes de inteligencia artificial trabajan sobre las mismas condiciones publicadas, por voz o por texto. Cada parte conserva sus propios documentos, cálculos y decisiones.

[Caso de Las Condes](#3-el-caso-de-las-condes) · [Probar sin instalar](#8-probar-sin-instalar) · [Ejecutar la demo](#9-ejecutar-la-demo) · [Arquitectura](#10-arquitectura) · [Fuentes](#2-evidencia-del-problema)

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

**Estado del proyecto** · El prototipo permite completar el proceso hasta que el Comprador recibe la Oferta. La publicación y el envío ocurren dentro de la plataforma. La conexión con Mercado Público y la evaluación de ofertas recibidas son parte de la [siguiente etapa](#7-siguiente-etapa).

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

## 1. El desafío

Al licitar un servicio por segunda vez, el municipio necesita saber qué puede reutilizar y qué debe corregir. Una fecha antigua, una cantidad distinta en dos anexos o una garantía mal descrita pueden obligar a revisar todo el expediente.

En el municipio, Abastecimiento cruza documentos extensos, actualiza montos y coordina respuestas de distintas áreas. En la constructora, el equipo de propuestas interpreta esos requisitos, calcula cantidades de obra, cotiza materiales y prepara documentos sin saber si se adjudicará el trabajo. Una omisión puede dejar fuera una Oferta. Una cantidad mal calculada puede consumir el margen de la obra. Para una pyme, participar también significa quitar horas a otros proyectos.

El desafío que elegimos es **detectar esas diferencias mientras todavía se pueden corregir** y dejar constancia de la evidencia que respalda cada decisión. Si el proceso debe repetirse, tanto el municipio como las empresas pierden trabajo y la comunidad espera más por el servicio.

## 2. Evidencia del problema

| Qué se observó en Chile | Fuente y alcance |
| --- | --- |
| **1.912 de 6.282** licitaciones públicas de construcción quedaron desiertas, un **30,44 %**. | [Estudio de la Universidad de Talca recogido por La Tercera](https://www.latercera.com/pulso/noticia/el-30-de-las-licitaciones-publicas-en-el-sector-construccion-se-declararon-desiertas-entre-enero-y-julio-de-2023/NPNDRVXDOJHQZCGVM2T3X4U6JE/), enero a julio de 2023. |
| La mediana de tiempo declarado fue de **55 horas por licitación**. El percentil 75 llegó a **240 horas**. | [Fiscalía Nacional Económica, 2020, tabla 10](https://www.fne.gob.cl/wp-content/uploads/2020/11/Informe-Final-EM05.pdf#page=169). La encuesta cubre el proceso de compra completo. |
| Cerca del **20 %** de las licitaciones presentaba diferencias entre los datos registrados y los documentos adjuntos. | [Fiscalía Nacional Económica, resumen ejecutivo](https://www.fne.gob.cl/wp-content/uploads/2020/11/Informe-Final-EM05.pdf#page=15). |
| En obras públicas, el **47,5 %** de los procesos de compra superó el plazo previsto. En municipios, la proporción fue de **41,8 %**. | [Diagnóstico publicado por CENIA en octubre de 2026][cenia]. Son dos grupos distintos. |
| La evaluación y la adjudicación originaron el **62 %** de los litigios de compras públicas entre 2010 y 2024. | [CENIA][cenia]. El estudio abarca las compras públicas de todos los sectores. |

[cenia]: https://cenia.cl/2026/10/09/cenia-se-adjudica-proyecto-fondef-para-apoyar-con-inteligencia-artificial-la-evaluacion-de-licitaciones-publicas-junto-al-serviu-metropolitano/

### 2.1 Qué encontramos en las municipalidades

En el análisis del equipo sobre [datos abiertos de ChileCompra](https://datos-abiertos.chilecompra.cl/), **39.983** licitaciones públicas municipales publicadas en 2025 recibieron al menos una oferta. El **13,8 %** quedó desierta y el **2,9 %** fue revocada. Entre los **1.613** procesos del tramo LR, de mayor monto, ambas situaciones sumaron **24,7 %**.

<details>
<summary>Cómo se calculó y qué límites tiene la comparación</summary>

El equipo agrupó los registros de las descargas mensuales por código de licitación para contar una sola vez cada proceso, aunque tuviera varias líneas u ofertas. Filtró el sector municipal y los tipos L1, LE, LP, LQ y LR. Usó los estados disponibles a mediados de abril de 2026. En el tramo LR, correspondiente a licitaciones desde 5.000 UTM, el 17,7 % quedó desierta y el 7,0 % fue revocada.

La muestra municipal incluye todos los rubros y excluye los llamados sin oferentes. Los porcentajes son cálculos del equipo sobre esa muestra. El estudio de construcción tiene otro período y otro universo.

</details>

Estas cifras dimensionan el problema. Por sí solas no explican por qué quedó desierta una Licitación ni cuánto podría ahorrar la plataforma.

## 3. El caso de Las Condes

La demostración recrea la **limpieza de quebradas de la comuna de Las Condes** a partir del proceso `2345-96-LR26`. El [expediente de prueba](src/tenders/demo-previous.ts), las [cotizaciones](tests/las-condes-prices.ts) y la [empresa](src/offers/demo-company.ts) usan datos sintéticos. Los montos del ejercicio no corresponden a una adjudicación real.

```mermaid
flowchart TB
  A["KAI prepara las Bases y los Anexos"] --> B["El Comprador revisa, confirma el monto y publica"]
  B --> C["El Proveedor elige la Licitación"]
  C --> D["Bob evalúa la viabilidad y prepara la Oferta cuando se lo piden"]
  D --> E["El Proveedor completa los datos y confirma los precios"]
  E --> F["El Proveedor solicita dos informes privados a Bob"]
  F --> G["El Proveedor revisa los hallazgos y decide si envía"]
  G -->|Enviar oferta| H["El Comprador recibe la Oferta sin los informes"]
```

### 3.1 El municipio prepara la Licitación con KAI

1. **Reconstruir el caso.** KAI lee las Bases administrativas y técnicas, los Anexos y el acta de adjudicación anterior. Reúne en una Ficha las Partidas, cantidades, plazos y antecedentes. La persona puede volver a la página citada y corregir lo que se leyó.
2. **Definir qué cambia.** KAI pregunta por las condiciones del nuevo llamado y distingue el monto estimado del contrato anterior, el adjudicado y el nuevo Presupuesto disponible. Registra lo que falta como un Pendiente con un responsable.
3. **Preparar el expediente.** KAI ayuda a redactar Bases y Anexos, propone criterios de evaluación y contrasta precios anteriores. El equipo revisa el análisis de precios unitarios (APU), las fechas, las garantías, las multas y la pauta de evaluación.
4. **Publicar.** En **Ficha → Revisión final**, el Comprador revisa las observaciones, puede descargar las Bases y Anexos en Word y confirma el monto. Solo entonces, si cumple los demás requisitos, puede elegir **Publicar Licitación**. Cambiar el monto exige confirmarlo de nuevo.

### 3.2 La constructora prepara la Oferta con Bob

1. **Decidir si participar.** El Proveedor elige la Licitación. Bob compara los requisitos con la Ficha de empresa, revisa la viabilidad legal, técnica y financiera e identifica antecedentes que faltan.
2. **Calcular el costo.** Para la cubicación, Bob usa las cantidades publicadas y los rendimientos de la empresa. Por ejemplo, para transportar **3.200 m³** de residuos a **0,03 horas de camión por m³**, la empresa debe presupuestar **96 horas de camión**. El Proveedor revisa los supuestos y confirma sus precios.
3. **Completar el formato exigido.** Bob prepara las secciones técnicas, los Anexos y los precios por Partida. Cada respuesta conserva el campo y el criterio que publicó el municipio.
4. **Revisar antes de enviar.** Una revisión busca causas de inadmisibilidad desde la perspectiva de la comisión. Otra advierte riesgos de costo, margen y ejecución para la empresa. Ambas son privadas. Si cambia la Oferta, hay que repetirlas.
5. **Enviar.** La persona revisa los hallazgos, reconoce los de admisibilidad y decide si envía. Reconocer una observación deja constancia de su lectura. El riesgo puede seguir vigente.

### 3.3 El municipio recibe la Oferta

En **Ofertas recibidas**, el Comprador ve la propuesta enviada con sus Anexos, respuestas técnicas, precios y total. La versión enviada queda fija. La [prueba de extremo a extremo](e2e/las-condes-journey.spec.ts) comprueba que llega al dueño de la misma Licitación que eligió el Proveedor.

| Momento | Información que cruza entre las partes | Información que se mantiene privada |
| --- | --- | --- |
| Publicación | Ficha pública, Presupuesto disponible, Partidas, requisitos, criterios, Bases y Anexos publicados. | Documentos previos del municipio, presupuesto referencial interno, APU, observaciones y visaciones. |
| Envío | La Oferta que la empresa decidió entregar. | Ficha interna de la empresa, análisis de viabilidad, desglose del APU, márgenes y revisiones. |

## 4. Transparencia y control humano

KAI incluye [controles de Recompra](src/tenders/repurchase-controls.ts) y [reglas de revisión](src/tenders/norm.ts) sobre plazos, garantías, ponderaciones y contradicciones. Por ejemplo, una pauta que no suma 100 % exige corregir los pesos antes de publicar. Una referencia a una norma anterior requiere revisar qué versión aplica al nuevo llamado.

Las observaciones orientan la revisión de requisitos específicos de la [Ley N.º 19.886](https://www.bcn.cl/leychile/navegar?idNorma=213004) y del [D.S. N.º 661 de 2024](https://www.bcn.cl/leychile/Navegar?idNorma=1209290). El equipo responsable verifica las fuentes, las excepciones y la normativa vigente. Algunos umbrales son provisionales. **El prototipo no certifica cumplimiento legal.** El objetivo es que las personas puedan justificar sus decisiones de acuerdo con las [buenas prácticas de ChileCompra](https://www.chilecompra.cl/buenas-practicas-en-compras-publicas/).

### 4.1 Cómo revisa Bob una Oferta

Cuando están listas las evaluaciones legal, económica y técnica, el servidor calcula la recomendación. Puede recomendar participar, participar con pendientes o no participar. Si el Proveedor decide avanzar, Bob coordina la preparación de los Anexos, la oferta técnica y el análisis de precio unitario (APU) de cada Partida. La persona completa los datos pendientes y confirma los precios.

```mermaid
sequenceDiagram
  actor P as Proveedor
  participant B as Bob
  participant C as Lectura del comité
  participant E as Lectura de la empresa
  P->>B: Pedir ambas revisiones
  par Admisibilidad
    B->>C: Revisar la Oferta contra las Bases
    C-->>B: Hallazgo sobre el Anexo
  and Costos y compromisos
    B->>E: Revisar precios contra costos
    E-->>B: Advertencia sobre el margen
  end
  B-->>P: Dos informes privados
  alt El Proveedor modifica la Oferta
    P->>B: Guardar cambios
    B-->>P: Ambas revisiones vencen
  else El Proveedor mantiene la versión revisada
    Note over P,B: La persona reconoce los hallazgos de admisibilidad y decide si envía
  end
```

Ambos revisores trabajan para el Proveedor. `buyer-advocate` lee lo que vería el comité evaluador. `bidder-advocate` también puede consultar los costos privados de la empresa. Ninguno lee el informe del otro. Las advertencias sobre el margen no requieren reconocimiento.

En modo de prueba, [reglas fijas](src/profile/bob/demo-reviews.ts) generan los hallazgos del ejemplo. En modo en vivo, [Bob delega las revisiones](src/profile/bob/instructions.md) al modelo configurado. En ambos modos, [el servidor comprueba la versión y los reconocimientos](docs/adr/0094-submit-reviewed-offer.md) antes de aceptar el envío.

## 5. Impacto esperado

En un piloto compararíamos expedientes de complejidad similar preparados con el proceso habitual y con KAI y Bob. Registraríamos el tiempo activo de las personas, los errores detectados y los que pasan a la siguiente etapa.

| Para quién | Qué cambiaría | Cómo lo mediríamos |
| --- | --- | --- |
| Abastecimiento y equipos técnicos | Recuperar antecedentes y detectar contradicciones antes de publicar. | Horas hasta tener Bases revisadas, correcciones posteriores y consultas por ambigüedad. |
| Constructoras y pymes | Decidir antes si conviene participar y evitar omisiones en la Oferta. | Horas por propuesta, campos obligatorios omitidos y ofertas inadmisibles por errores de forma. |
| Empresas que ejecutan la obra | Revisar consumos, costos y márgenes antes de fijar precios. | Diferencias entre cantidades estimadas y ejecutadas y entre costo presupuestado y real. |
| Estado y ciudadanía | Facilitar la competencia y reducir repeticiones que postergan servicios. | Oferentes admisibles por proceso, participación de pymes, llamados repetidos y días hasta la adjudicación. |

Aún no hemos medido el ahorro en un piloto. Para evaluar si el tiempo recuperado mejora la participación, también compararíamos cuántas pymes llegan a presentar una Oferta admisible.

## 6. Más allá de la demo

El recorrido guiado muestra la publicación, la revisión privada y el envío. También puedes explorar estas capacidades por separado.

| Capacidad | Cómo funciona |
| --- | --- |
| [Memoria](#memory) | Cada conversación conserva su propio resumen. En modo de prueba puedes guardar preferencias. En vivo, el modelo las recibe solo si activas **Usar en todos mis chats** y guardas el cambio. |
| [Voz](#133-voz-y-texto-en-la-misma-conversación) | Puedes hablar con KAI o Bob en el mismo chat. La voz requiere ElevenLabs y puede generar cargos incluso en modo de prueba. |
| [Lectura de PDF escaneados (OCR)](#diagnose-a-failed-scan) | En modo en vivo, KAI usa Reducto para extraer texto de documentos escaneados. |
| [Comparación histórica](#compare-previous-offers) | KAI compara los precios de los Insumos con los de ofertas anteriores de la misma Licitación. Las cotizaciones deben seguir el formato estructurado del ejemplo. |
| [Versionado](docs/adr/0032-history-of-tender-and-offer-writes.md) | Cada guardado del Borrador crea una versión. El historial de la Licitación y de la Oferta registra qué cambió, quién lo hizo y cuándo. |
| [Trazabilidad](#inspect-a-turn-in-posthog) | Con PostHog puedes seguir las llamadas al modelo y a las herramientas, medir cuánto tardan e identificar dónde falló un turno. |
| [Control de gasto](#live-mode-and-spending-cap) | El servidor comprueba el presupuesto compartido antes de cada llamada al modelo. Las llamadas en curso pueden superar el límite. |
| [Evaluaciones](tests/evals/cycles.ts) | El catálogo vincula 39 ciclos de comportamiento con sus pruebas y señala qué falta verificar. Las pruebas con un modelo real se ejecutan por separado. |

### 6.1 Límites actuales

- La publicación de la Licitación y el envío de la Oferta ocurren dentro de esta plataforma. No hay integración para publicar o postular directamente en Mercado Público.
- El editor de la Ficha permite modificar el texto extraído, pero no reproduce el diseño del PDF original.
- Fuera del entorno local, [un operador crea las cuentas](#hosted-demo-accounts). La aplicación no ofrece recuperación de cuentas por correo, cuotas de gasto individuales ni eliminación automática de datos.

## 7. Siguiente etapa

- **Validar con equipos reales.** Probar con municipalidades y constructoras, medir los resultados anteriores y ampliar los casos a otras categorías de obras y servicios.
- **Consultar Mercado Público y otros sistemas del Estado.** Recuperar licitaciones, adjudicaciones y precios históricos con su fuente y fecha. Usar esos antecedentes para reconocer errores recurrentes y mejorar plantillas por categoría a medida que se acumulen casos validados.
- **Apoyar la evaluación de ofertas recibidas.** KAI podría verificar admisibilidad y comparar las propuestas técnicas y económicas con los criterios y ponderaciones publicados. La recomendación de la oferta más conveniente para el Estado mostraría cada puntaje, su cálculo y la evidencia documental. La comisión revisaría el análisis y la autoridad competente decidiría la adjudicación.

## 8. Probar sin instalar

Descarga los ejemplos de [KAI](examples/workspaces/Kai.html) y [Bob](examples/workspaces/Bob.html) con **Download raw file** en GitHub. Abre los archivos HTML en el navegador. Son recorridos interactivos independientes con datos de ejemplo. Al recargar se reinician. Para que una cuenta reciba lo que envía la otra, ejecuta la aplicación local.

## 9. Ejecutar la demo

El **modo de prueba** (`AGENT_MODE=demo`) usa respuestas programadas y permite recorrer el flujo por texto sin claves de servicios externos. El **modo en vivo** (`AGENT_MODE=live`) ejecuta las instrucciones de los agentes con un modelo real. La voz y la lectura de escaneos requieren servicios adicionales.

En modo de prueba, adjunta un PDF con texto y pide «Crea un documento editable». Edita y guarda el **Borrador**. Luego pide «Resume el adjunto» y comprueba que la respuesta incluye la fuente y mantiene intacta tu versión.

<a name="run-locally"></a>

### 9.1 Preparar el entorno local

Necesitas Git, Node.js 24 o 26, npm y PostgreSQL 17 o posterior. La configuración de Docker Compose usa PostgreSQL 17 en `127.0.0.1:55432`. Trabaja con una base vacía y datos de prueba.

```sh
git clone https://github.com/hack-cchc-2026/kairos.git
cd kairos
npm ci
```

Si ya tienes el repositorio, comienza con `npm ci` en la raíz. En una terminal compatible con `sh`, genera la configuración local una vez. El comando crea secretos para la base de datos y la firma de sesiones. Conserva cualquier `.env` existente.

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

Abre [localhost:3000](http://localhost:3000) en dos perfiles distintos del navegador. La dirección debe coincidir con `BETTER_AUTH_URL`. Elige **Crear cuenta** y registra a `compras@example.com` como **Comprador** y a `empresa@example.com` como **Proveedor**. Cada cuenta conserva su rol. Al iniciar sesión verás **Mis licitaciones**.

<a name="hosted-demo-accounts"></a>

El [registro local](src/server/sign-up.ts) solo se habilita en `localhost`, `127.0.0.1` o `[::1]`. En una demo alojada, el operador [habilita las cuentas por separado](docs/adr/0090-hosted-demo-has-two-operator-provisioned-accounts.md) y la portada solo ofrece **Iniciar sesión**. Mantén los accesos, las claves de servicios y los archivos reales fuera del repositorio.

<a name="1-probar-la-demo-con-dos-cuentas"></a>

### 9.2 Probar la demo con dos cuentas

Usa las cuentas nuevas del paso anterior. El primer comando publica la Licitación a nombre del Comprador. El segundo reemplaza la Ficha del Proveedor por la de Constructora Cordillera. Ejecuta ambos en otra terminal desde la raíz del proyecto.

```sh
npm run db:seed -- compras@example.com
npm run db:seed:company -- empresa@example.com
```

1. Guarda el identificador que imprime el primer comando. La Licitación se llama **Servicio de limpieza de quebradas (demo de entrega)**. Sin el correo, el comando crea un caso distinto cuyo dueño es un Comprador sintético.
2. En la cuenta de Proveedor, abre **Cuenta → Licitaciones**. Si el caso no aparece, borra el filtro **Región** y pulsa **Filtrar**. Busca el identificador y elige **Preparar oferta**. Bob responde «Recomendación: Participar con pendientes».
3. Envía este mensaje en el chat de Bob.

   > Prepara todas las partidas. 0,02 horas de camión por m2; 0,03 horas de camión por m3; 1 hora de camión por un.

4. En **Oferta**, escribe `12` en **Plazo de inicio en días corridos**. En **Acepta las bases**, elige **No** para provocar el aviso de la demo. Selecciona **Guardar anexos**.
5. En **Plan de seguridad y prevención de riesgos**, escribe «Inspección diaria de faenas». Elige **Guardar oferta técnica** y luego **Confirmar precios**. Verás cuatro precios confirmados y un total de **CLP 130.910.000**.
6. Elige **Pedir ambas revisiones** y vuelve a **Oferta**. En **Comité evaluador** verás «El Anexo indica que no aceptas las bases». El informe de **Empresa** pide verificar el margen de la primera Partida.
7. Comprueba que **Enviar oferta** sigue deshabilitado. Para continuar con el ejemplo, marca **Reconozco este Hallazgo de admisibilidad** y elige **Enviar oferta**. Reconocer el Hallazgo deja constancia de que lo leíste. La respuesta del Anexo sigue siendo **No**.
8. Como Comprador, abre **Ofertas recibidas**. Verifica el nombre de la empresa y el total. Los dos informes quedan en la cuenta del Proveedor.

Si quieres probar una corrección, detente en el paso 6. Cambia el plazo de 12 a 13 días y guarda los Anexos. Las dos revisiones vencen. Vuelve a pedirlas y reconoce el Hallazgo de la nueva versión. La [prueba de entrega](e2e/delivery.spec.ts) verifica que el Comprador recibe el plazo de 13 días.

La [carga de ejemplo](scripts/seed-demo.ts) reutiliza el mismo identificador para el mismo Comprador. Si vuelves a elegir el mismo caso con esa cuenta, se abre la Oferta existente. Para practicar otro envío usa otra publicación o una cuenta de Proveedor de prueba distinta.

### 9.3 Recorrido completo desde cuatro PDF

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

<details>
<summary>Preparar las cuentas de una demo alojada</summary>

Después de migrar la base, configura `DATABASE_URL` y `BETTER_AUTH_URL` del entorno de destino. El operador crea las cuentas de demostración con este comando.

```sh
(set -o noclobber; umask 077; node --import tsx scripts/provision-demo-accounts.ts > "$HOME/bob-demo-accounts.json")
```

El script crea `kai@demo.example.com` y `bob@demo.example.com` en una transacción. Si existe alguna de las cuentas, se detiene sin modificarla. Guarda las contraseñas fuera del repositorio y comparte cada una por separado. Para ensayar, usa `npm run db:seed -- kai@demo.example.com` y verifica la Ficha de empresa del Proveedor.

Comprueba el commit activo en Railway según el [procedimiento de despliegue manual](docs/adr/0035-production-on-railway.md). Integrar cambios en `main` no despliega la aplicación.

</details>

## 10. Arquitectura

Los dos agentes comparten el motor de conversación. El servidor elige el perfil según la sesión y valida qué herramientas puede usar cada participante. La persona puede escribir, hablar, consultar las fuentes y editar documentos con historial de versiones.

| Componente | Responsabilidad | Dónde verlo |
| --- | --- | --- |
| Next.js, React y Univer Docs | Inicio de sesión, plan de trabajo, conversación, documentos y edición. | [Interfaz](DESIGN.md) · [Espacio de trabajo](src/app/chat/workspace.tsx) |
| Better Auth, Hono y Zod | Identidad, permisos, validación y entrega progresiva de las respuestas. | [Autenticación](src/auth.ts) · [API](src/server/api.ts) · [Cliente](src/app/chat/network.ts) |
| Motor de agentes | Carga perfiles, limita llamadas, delega tareas y valida citas. | [Motor](src/server/agent.ts) · [Perfiles](src/profile/index.ts) · [Roles](src/shared/agents.ts) |
| Reglas del proceso | Verifican los requisitos de publicación y el formato de la Oferta independientemente del modelo. | [Licitación](src/tenders/rules.ts) · [Oferta](src/offers/rules.ts) |
| PostgreSQL y Drizzle | Guardan conversaciones, páginas, revisiones y entregas. Los esquemas `public`, `kai` y `bob` separan los datos compartidos de los de cada rol. | [Esquema](src/server/schema.ts) · [Migraciones](drizzle/) · [Reglas de escritura](docs/adr/0018-tender-and-offer-parts-and-publishing-rules.md) |

<a name="agents-and-subagents"></a>

### 10.1 Quién hace cada tarea

- [KAI](src/profile/kai/index.ts) delega la reconstrucción de antecedentes en `history-analyst`, el presupuesto y el cronograma en `budget-estimator` y la redacción en `bases-writer`. La [revisión de consistencia](src/profile/kai/review-request.ts) aplica [reglas deterministas](src/tenders/review.ts) al borrador guardado.
- [Bob](src/profile/bob/instructions.md) organiza el trabajo legal, financiero y técnico con `legal-analyst`, `financial-analyst` y `technical-analyst`. `buyer-advocate` y `bidder-advocate` realizan las dos revisiones privadas de la empresa.

Solo KAI y Bob conversan con la persona. Cada subagente recibe una tarea acotada, tiene [permisos de escritura explícitos](src/shared/writers.ts) y devuelve su resultado al agente que lo convocó. El servidor verifica las citas contra el texto de la página autorizada. El servidor obtiene la identidad de la sesión y limita los permisos por rol. Las instrucciones que aparecen en un archivo no conceden permisos.

## 11. Qué construimos y qué usamos

Desarrollamos el espacio de trabajo, los perfiles de KAI y Bob, las herramientas que puede usar cada uno y las reglas para publicar y enviar. El equipo implementó el cálculo de precios, la verificación de citas y el control de versiones de la Oferta.

```mermaid
flowchart LR
  subgraph team["Código del equipo"]
    UI["Chat, Ficha y Oferta"] --> Core["Perfiles, permisos y reglas"]
    Core -->|Prueba| Demo["Respuestas programadas"]
  end
  subgraph deps["Librerías y servicios"]
    Docs["Univer Docs"]
    Voice["ElevenLabs"]
    Model["LangChain y OpenAI"]
    Data[("PostgreSQL")]
    Scan["Reducto"]
  end
  UI --> Docs
  UI -.->|Voz opcional| Voice
  Core -->|En vivo| Model
  Core --> Data
  Core -.->|OCR opcional| Scan
```

| Tecnología de terceros | Para qué la usamos |
| --- | --- |
| Next.js y Hono | La interfaz y la [API comparten un proceso](docs/adr/0007-hono-api-inside-nextjs.md). El chat obtiene los tipos de las rutas directamente del servidor. |
| Better Auth | [Gestiona las sesiones](docs/adr/0001-identity-and-access.md) para que el servidor identifique a la persona que abre cada conversación. |
| PostgreSQL y Drizzle | Guardan los datos y sus versiones. La [búsqueda en español](docs/adr/0017-attachment-pages-searched-in-postgresql.md) permite citar una cláusula por página sin mantener otro índice en un servicio externo. |
| LangChain y Deep Agents | Ejecutan los turnos del modelo. Nuestra herramienta [`delegate`](docs/adr/0016-subagents-run-behind-a-server-delegate-tool.md) limita cada tarea a los permisos del subagente. |
| OpenAI | El modelo se configura en `OPENAI_MODEL`. Con [`gpt-6.3-astra`](docs/adr/0096-astra-uses-responses-with-medium-reasoning.md) usamos Responses para combinar razonamiento y llamadas a herramientas. |
| shadcn/ui y Univer Docs | Reutilizamos controles de interfaz y un [editor compartido](docs/adr/0112-univer-document-editing.md) que conserva el formato de los borradores entre versiones. |
| ElevenLabs, opcional | Permite [hablar con el agente](#133-voz-y-texto-en-la-misma-conversación) en la misma conversación. La voz puede generar cargos incluso en modo de prueba. |
| Reducto, opcional | KAI puede [extraer texto de PDF escaneados](#diagnose-a-failed-scan) en modo en vivo. |
| PostHog, opcional | Permite [seguir un turno](#inspect-a-turn-in-posthog) y localizar una llamada fallida sin registrar el contenido de la conversación. |

## 12. Estructura del repositorio

| Ruta | Qué encontrarás |
| --- | --- |
| [src/app](src/app/) | Pantallas de la aplicación y rutas de Next.js. |
| [src/profile/kai](src/profile/kai/) y [src/profile/bob](src/profile/bob/) | Instrucciones, herramientas, permisos y ejemplos de cada agente. |
| [src/tenders](src/tenders/) y [src/offers](src/offers/) | Reglas para preparar la Licitación y la Oferta. |
| [src/server](src/server/) | API, ejecución de turnos, almacenamiento e integraciones. |
| [scripts](scripts/) | Cuentas de prueba, datos de ejemplo y generación de PDF. |
| [tests/evals](tests/evals/) y [e2e](e2e/) | Evaluaciones de comportamiento y pruebas de navegador. |
| [GLOSSARY.md](GLOSSARY.md) y [docs/adr](docs/adr/) | Términos del dominio y decisiones de arquitectura. |

## 13. Configuración y operación

Consulta las variables en [`.env.example`](.env.example). Activa solo los servicios que necesites y reinicia el servidor tras cambiar la configuración. Las claves se configuran en el servidor. Para probar, usa datos sintéticos y una base de datos local aislada.

<a name="memory"></a>

### 13.1 Memoria y versiones

En el espacio de trabajo, **Actividad** muestra cambios guardados y **Progreso** aparece durante una respuesta. El editor guarda versiones del Borrador. Desde **Cuenta → Memoria** puedes activar o borrar notas para futuras conversaciones. A partir del décimo intercambio, el modelo en vivo recibe un resumen de los mensajes antiguos y los últimos ocho intercambios completos de esa conversación. Para validar un detalle, vuelve al mensaje o a la página original.

En **Memoria**, activa **Usar en todos mis chats** y elige **Guardar memoria**. Desactiva la opción y guarda para dejar de compartir tus preferencias. Para eliminarlas, selecciona **Borrar memoria** y guarda. Las respuestas anteriores siguen en cada conversación.

<a name="live-mode-and-spending-cap"></a>

### 13.2 Modo en vivo y costos

Configura `AGENT_MODE=live`, `OPENAI_API_KEY`, un `OPENAI_MODEL` compatible con herramientas y los precios por millón de tokens en `OPENAI_INPUT_USD_PER_MTOK` y `OPENAI_OUTPUT_USD_PER_MTOK`. El servidor rechaza turnos si falta la configuración necesaria. `OPENAI_BASE_URL` permite usar un proveedor compatible de confianza. El perfil de [`gpt-6.3-astra`](docs/adr/0096-astra-uses-responses-with-medium-reasoning.md) usa Responses con razonamiento medio y `store: false`.

El proveedor recibe los mensajes, borradores y fragmentos seleccionados para el turno. `SPEND_CAP_USD` limita el gasto estimado compartido por la base, con un valor inicial de 100 USD. Se comprueba antes de cada llamada. Las llamadas en curso pueden superar el saldo restante y los precios reales pueden variar. Si se interrumpe la conexión, recarga la conversación antes de repetir una solicitud. Una nueva solicitud puede generar otro cobro.

<a name="configure-speech"></a>

### 13.3 Voz y texto en la misma conversación

Elige **Hablar con KAI** o **Hablar con Bob** y autoriza el micrófono. La ruta `/voz` abre una conversación con el micrófono apagado. La voz necesita un navegador con Web Locks y HTTPS fuera del entorno local. Al ocultar la pestaña o elegir **Terminar**, se cierra la llamada. Una solicitud ya enviada sigue en curso.

- **Transcripción y lectura.** Configura `ELEVENLABS_API_KEY` y deja vacíos ambos identificadores de agente. Scribe Realtime pausa la escucha mientras el agente trabaja y durante la reproducción.
- **Conversación con Realtime Mini.** Configura además `ELEVENLABS_KAI_REALTIME_AGENT_ID` para [KAI](agent_configs/kai.json) y `ELEVENLABS_REALTIME_AGENT_ID` para [Bob](agent_configs/bob.json). Deben ser agentes privados distintos. Puedes interrumpir, consultar el avance o dejar otra instrucción en espera mientras se completa la anterior.

KAI usa la misma voz y los mismos parámetros de síntesis que Bob. Actualiza el perfil privado de KAI en ElevenLabs sin cambiar su identificador. Si preguntas de qué licitación están hablando, KAI puede responder en la llamada con el nombre de la ficha o el tema del borrador guiado mientras el chat trabaja.

Al iniciar la llamada, ElevenLabs recibe [datos de la licitación abierta](docs/adr/0191-voice-in-the-open-tender.md) cuando están disponibles. Incluyen el nombre, la institución compradora, la etapa y la próxima acción. KAI distingue la licitación anterior por su código y, si figura en el catálogo, su nombre. Bob usa la licitación publicada de la oferta. Estos datos se actualizan durante la llamada.

El chat conserva las solicitudes de trabajo y las respuestas. En el modo conversacional, ElevenLabs procesa audio, etiquetas de actividad y un extracto de la respuesta que puede incluir texto de documentos. La voz tiene un costo separado, incluso en modo de prueba. Consulta el [diseño de la llamada](docs/adr/0178-voice-during-a-turn.md) y verifica los perfiles configurados con `node --test tests/voice-profile.mjs`.

<a name="compare-previous-offers"></a>

### 13.4 Comparar precios anteriores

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

### 13.5 Archivos y originales privados

La demo lee TXT en UTF-8 y PDF con capa de texto. Por defecto conserva el texto extraído y usa [búsqueda en español con PostgreSQL](docs/adr/0017-attachment-pages-searched-in-postgresql.md). Para escaneos con KAI en modo en vivo, configura `REDUCTO_API_KEY` y `REDUCTO_USD_PER_PAGE`. Los PDF que requieren reconocimiento óptico pueden enviarse al proveedor y generar cargos.

Para conservar los originales nuevos, configura `OBJECT_STORAGE_PROVIDER=s3`, `BUCKET`, `ENDPOINT` con HTTPS, `REGION`, `ACCESS_KEY_ID` y `SECRET_ACCESS_KEY` en un almacenamiento privado. Una configuración incompleta impide la carga. Si el archivo se cargó antes de activar el almacenamiento, solo podrás consultar su texto.

Abre el PDF desde **Antecedentes** en KAI o **Mi oferta** en Bob. El [visor del navegador](docs/adr/0193-full-tab-pdfs.md) ocupa toda la pestaña. Al seguir una cita, se abre la página correspondiente. En una Licitación reutilizada, el nombre del PDF abre el original y otra entrada abre la copia editable. Para volver a procesar el archivo, regresa a la conversación de origen. El [visor privado](docs/adr/0115-view-original-pdfs.md) y el [acceso desde una copia](docs/adr/0184-pdf-source-for-reused-tenders.md) comprueban los permisos. Si el navegador no muestra el PDF, usa **Ver original** o **Descargar original** junto al archivo en la conversación. Volver a procesar un documento puede generar otro cobro.

<a name="register-published-documents-in-bob"></a>

#### Registrar documentos publicados en Bob

Después de aplicar las migraciones 0021 y 0022, identifica los archivos que publicó el comprador. Omite los respaldos privados de la empresa. Bob usa los originales y las páginas ya importadas en la conversación del proveedor.

1. Prepara un manifiesto JSON privado con `conversationId`, `offerId`, `tenderId`, el `requestId` de la importación y un arreglo `documents`. Cada entrada debe incluir `attachmentId`, un título breve en `title`, el resumen SHA-256 del original en minúsculas en `originalSha256` y el número de páginas en `pageCount`.
2. Usa `section` con el valor `bases` para el único PDF oficial de las Bases y `annexes` para los formularios. Omite el campo en los demás documentos. Mantén el manifiesto fuera del repositorio y de los registros.
3. Ejecuta `node_modules/.bin/tsx scripts/register-publications.ts < manifest.json` en el servicio de destino y verifica la cantidad registrada. Si un archivo no coincide, se revierte el lote. Repetir el mismo registro conserva las ediciones.
4. Entra a la licitación como proveedor. **Bases** abre el PDF original. Cada copia de **Documentos publicados** abre en Univer y se guarda automáticamente. El proveedor completa las respuestas y precios definitivos en **Oferta**.

Consulta la [decisión 0189](docs/adr/0189-bob-working-copies.md) para revisar los permisos y el historial de versiones.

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

### 13.6 Límites de ejecución

Los perfiles de [KAI](src/profile/kai/index.ts) y [Bob](src/profile/bob/index.ts) se validan [al iniciar](src/profile/limits.ts). Cada subagente tiene sus propios límites de llamadas y comparte el plazo del turno y el presupuesto.

| Límite | Valor por agente |
| --- | --- |
| Adjuntos por turno | 3 archivos de hasta 20 MiB cada uno |
| Documento | Hasta 200 páginas por PDF y 1.000.000 de caracteres extraídos por archivo |
| Mensaje y lectura | 8.000 caracteres por mensaje y hasta 8.000 por lectura de página |
| Llamadas del agente principal | Hasta 12 al modelo y 24 a herramientas por turno |
| Duración y salida | 4 minutos por turno y hasta 4.096 tokens de salida solicitados por llamada |

<details>
<summary>Ajustar los límites y consultar la API</summary>

Ajusta solo los valores necesarios en `limits` del perfil y reinicia el servidor. [defineLimits](src/profile/limits.ts) rechaza claves desconocidas y valores inválidos. La solicitud admite hasta `maxFiles × maxFileMiB + 1` MiB. Cada subagente comparte el plazo del turno y tiene sus propios límites de llamadas.

```ts
limits: defineLimits({
  maxPdfPages: 80,
  maxReadChars: 12000,
  maxToolCalls: 100,
  maxModelCalls: 30,
  timeoutMs: 180000,
}),
```

La [API de Hono](src/server/api.ts) y el [cliente](src/app/chat/network.ts) comparten los tipos de rutas. Usa `signedIn` para rutas privadas y `owned` para comprobar la propiedad de una conversación. Para escrituras JSON usa `jsonBody` con el esquema de Zod. Better Auth mantiene su propia ruta.

El [perfil del analista de antecedentes](src/profile/kai/history-analyst.ts) muestra cómo declarar herramientas y límites. El servidor rechaza las llamadas fuera de la lista autorizada. Los subagentes reciben su tarea y el índice de archivos. Los dos revisores de Bob reciben una tarea fija sin ese índice y consultan solo el material autorizado.

</details>

<a name="inspect-a-turn-in-posthog"></a>
<a name="server-logs"></a>

### 13.7 Observabilidad y diagnóstico

Configura `POSTHOG_REGION` con `us` o `eu` y `POSTHOG_PROJECT_TOKEN` para habilitar trazas y registros del servidor. Si falta uno, ambos quedan desactivados. Busca `kai.turn` o `bob.turn` en **AI observability → Traces** por identificador de ejecución. En **Logs**, filtra el servicio `bob-platform` por `agent_turn` y `run_id`. Las demás solicitudes de Hono se registran como `http_request`.

La [telemetría](src/server/trace.ts) permite revisar tiempos, herramientas, delegaciones, éxito y consumo disponible. Excluye mensajes, archivos, respuestas y datos de cuenta. Puede perderse si se interrumpe el proceso. La base de datos conserva el registro de costos.

Un turno puede fallar después de una respuesta HTTP 200. Busca `agent_turn` por `run_id` y revisa `actor`, `duration_ms` y `success`. Para el resto de la [API](src/server/api.ts), filtra `http_request` por método, ruta y código de respuesta. Consulta el [diseño de los registros](docs/adr/0045-posthog-server-logs.md).

<a name="verify"></a>

## 14. Verificación y evaluaciones

El [catálogo de 39 ciclos](tests/evals/cycles.ts) vincula cada comportamiento con sus pruebas y registra brechas de cobertura. [CI](.github/workflows/ci.yml) ejecuta la verificación de tipos, ESLint, las pruebas unitarias y de PostgreSQL y la compilación. Las pruebas de navegador se ejecutan por separado.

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

Para usar Chrome instalado, configura `BROWSER_CHANNEL=chrome`. Con el servidor en modo de prueba y una base aislada, puedes verificar ambos recorridos en una sola ejecución.

```sh
npm run e2e -- e2e/delivery.spec.ts e2e/las-condes-journey.spec.ts --workers=1
```

<details>
<summary>Ejecutar pruebas con un proveedor</summary>

Para probar el adaptador sin consumir saldo, ejecuta `npm run fake-openai` y configura `OPENAI_BASE_URL=http://127.0.0.1:55473/v1` en el servidor de prueba. Con `npm run live`, cada rol busca una cláusula en un PDF de 150 páginas.

Para evaluar el modelo real, inicia el servidor en modo en vivo con una base independiente. Usa el mismo `BETTER_AUTH_URL` para `npm run live:cases`. El caso de Bob requiere `LIVE_TENDER_ID` con el identificador de una Licitación publicada, `LIVE_SEED_COMPANY=1` y una `DATABASE_URL` local. Con `LIVE_REDUCTO=1` también se prueba la lectura de escaneos y puede haber cargos adicionales.

</details>

La plataforma está preparada para desarrollo local y demostraciones con acceso restringido. Antes de ampliar el acceso hay que definir recuperación de cuentas, cuotas por persona, retención y borrado de archivos y operación de los servicios externos.

[Glosario](GLOSSARY.md) · [Decisiones de arquitectura](docs/adr/index.md) · [Interfaz](DESIGN.md) · [Historial de cambios](CHANGELOG.md)
