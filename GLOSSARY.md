# bob-platform · Glosario

La plataforma aloja dos agentes sobre el mismo motor. KAI trabaja con el Comprador y Bob con el Proveedor. El vocabulario se divide en tres contextos, cada uno con su sección: [Plataforma](#plataforma), [Preparación de licitaciones](#preparación-de-licitaciones) y [Preparación de ofertas](#preparación-de-ofertas). [Relaciones entre contextos](#relaciones-entre-contextos) dice qué cruza de uno a otro ([ADR 0099](docs/adr/0099-single-glossary-with-a-section-per-context.md)). Las decisiones de arquitectura están en [docs/adr](docs/adr/).

La interfaz usa los términos en español. Entre paréntesis va el identificador en inglés cuando existe en el código.

## Relaciones entre contextos

- **Plataforma → los dos contextos**: el Rol de cuenta decide el agente. Una cuenta de Comprador trabaja con KAI y una de Proveedor con Bob.
- **Preparación de licitaciones → Preparación de ofertas**: Bob se ajusta a lo que KAI publica. La Ficha, las Partidas, los Requisitos, los Criterios de evaluación, los Anexos y las Secciones técnicas de una Licitación publicada son el formato de la Oferta. Bob llena ese formato sin agregar, quitar ni renombrar campos.
- **Preparación de licitaciones ⇸ Preparación de ofertas**: el APU y el Presupuesto referencial de KAI, los Hallazgos y las Visaciones no cruzan. Bob arma su propio APU sobre las mismas Partidas.
- **Términos compartidos**: Pendiente, APU e Insumo significan lo mismo en los dos contextos. En una Licitación, el Pendiente nombra un rol del Comprador. En una Oferta, al Oferente. Hallazgo existe en los dos con su propio alcance.
- **Subagentes**: cada uno escribe solo su parte. KAI: `history-analyst`, `budget-estimator`, `bases-writer` y `consistency-reviewer`, que solo escribe Hallazgos. Bob: `legal-analyst`, `financial-analyst` y `technical-analyst`, uno por área de la Oferta. `buyer-advocate` y `bidder-advocate` escriben sus propias Revisiones adversariales. Estos Hallazgos son privados del Proveedor. KAI y Bob no escriben partes: solo publican y envían.

## Plataforma

Cuentas, conversaciones, archivos, agentes y los términos comunes a la Licitación y la Oferta.

### Partes

**Comprador** (`buyer`):
La municipalidad que licita. Su cuenta trabaja con KAI.
_Avoid_: Mandante, cliente

**Proveedor** (`supplier`):
La empresa registrada en la plataforma. Su cuenta trabaja con Bob.
_Avoid_: Vendedor, contratista

### Cuentas

**Cuenta** (`user`):
La identidad que inicia sesión y es dueña de sus conversaciones, licitaciones y ofertas. Cerrar sesión no borra nada.
_Avoid_: Usuario, perfil

**Rol de cuenta** (`buyer`, `supplier`):
Comprador o Proveedor. Se elige al registrarse, no cambia y decide con qué agente conversa la cuenta.
_Avoid_: Tipo de usuario, permiso

**Sesión** (`session`):
Acceso temporal a una cuenta.
_Avoid_: Login, ingreso

**Memoria** (`accountMemory`):
Notas que la persona guarda para todas sus conversaciones. El agente las recibe solo mientras están activadas.
_Avoid_: Preferencias, perfil

### Agentes

**Agente** (`kai`, `bob`):
Asistente que conversa con la persona, delega en sus subagentes y reúne los resultados. La plataforma tiene dos: KAI y Bob.
_Avoid_: Bot, asistente, orquestador

**KAI** (`kai`):
El agente del Comprador. Prepara la Licitación con Abastecimiento y la publica cuando la persona lo pide.

**Bob** (`bob`):
El agente del Proveedor. Coordina la preparación de la Oferta y delega la Revisión adversarial a `buyer-advocate` y `bidder-advocate`. Solo la persona envía.

**Subagente** (`history-analyst`, `legal-analyst` y los demás):
Ayudante de un agente con una sola responsabilidad. No conversa con la persona, no llama a otro subagente y escribe solo su parte de la Licitación o de la Oferta.
_Avoid_: Agente, worker, herramienta

**Perfil del agente** (`AgentProfile`):
Las instrucciones, herramientas, límites y subagentes de un agente.
_Avoid_: Configuración, prompt

**Herramienta** (`ToolSpec`):
Capacidad con nombre y entrada validada que un agente o subagente puede usar.
_Avoid_: Función, acción, skill

**Modo de prueba** (`demo`):
Ejecución con respuestas de ejemplo, sin modelo. Sirve para recorrer la interfaz, no para evaluar al agente.
_Avoid_: Simulación, mock

**Modo en vivo** (`live`):
Ejecución con un modelo real.
_Avoid_: Producción

### Conversaciones

**Conversación** (`conversations`, `Thread`):
Los mensajes y adjuntos privados entre una cuenta y su agente. La interfaz llama «Nuevo chat» a la acción que la inicia.
_Avoid_: Chat, hilo

**Mensaje** (`Message`):
Un aporte guardado de la persona o del agente. Su posición fija el orden.
_Avoid_: Respuesta, entrada

**Turno** (`runs`):
Un intento de responder a un Mensaje. Una Conversación tiene a lo sumo un Turno en curso, y un Turno fallido puede dejar un Mensaje sin respuesta.
_Avoid_: Ejecución, request

**Solicitud** (`requestId`):
Un envío dentro de una Conversación. Repetir la misma Solicitud devuelve el mismo Turno.
_Avoid_: Reintento, petición

**Contexto** (`Input`):
El material que el agente recibe en un Turno.
_Avoid_: Prompt, memoria

**Progreso** (`activity`):
Aviso en vivo durante un Turno. Desaparece cuando termina la respuesta y no se guarda en la Actividad.
_Avoid_: Log, evento

### Espacio de trabajo

Lo que la interfaz muestra de una Licitación o una Oferta. Todo se deriva en cada lectura de lo que la cuenta ya recibe y nada se guarda ([ADR 0086](docs/adr/0086-workspace-derived-from-what-the-account-reads.md)).

**Mis licitaciones** (`Listing`):
La pantalla de inicio de toda cuenta, incluso cuando la lista está vacía. Agrupa sus Licitaciones u Ofertas en «En curso» y «Anteriores». Cada fila muestra el nombre de la Licitación, la entidad, la Fase y el cierre. El Proveedor también ve «Disponibles para postular», con las Licitaciones publicadas para las que aún no abrió una Oferta.
_Avoid_: Proyectos, dashboard

**Fase** (`phase`):
Dónde está una Licitación o una Oferta en Mis licitaciones: «En preparación», «En revisión final», «Publicada» o «Enviada». Se calcula del estado guardado y de lo que bloquea publicar o enviar.
_Avoid_: Estado, Etapa

**Plan de trabajo** (`stages`):
Los Pasos que llevan una Licitación hasta su publicación o una Oferta hasta su envío.
_Avoid_: Checklist, flujo

**Paso** (`Stage`):
Una fila del Plan de trabajo: «Analizar la oportunidad», «Revisar bases» y los demás. El último Paso de una Licitación es «Revisión final», la pantalla donde se publica; el de una Oferta es «Preparar el envío», porque «Revisión» queda para la revisión adversarial. Queda completado solo por un dato guardado y pide revisión solo mientras algo guardado espera a la persona. No es una Etapa: en una Oferta, la Etapa es la preparación de un área, con su propio estado ([ADR 0033](docs/adr/0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md)).
_Avoid_: Etapa, tarea, fase

**Actividad** (`Entry`):
Hechos guardados de una Licitación o una Oferta, del más reciente al más antiguo. Se consultan desde el Plan de trabajo en una pestaña que permite filtrar por Paso. Incluyen respuestas con Cita, revisiones de cláusulas, montos confirmados, revisiones de la Oferta, la Versión vigente del Borrador y el envío de la Oferta.
_Avoid_: Historial del proyecto, log, auditoría

**Grafo de conocimiento** (`Graph`):
Los documentos, secciones y Citas de una Licitación o una Oferta, con sus vínculos guardados. Se abre desde «Analizar la oportunidad» en la pestaña «Oportunidad».
_Avoid_: Mapa, red

### Archivos y evidencia

**Adjunto** (`DocumentText`):
PDF o TXT que la persona adjunta a un Mensaje. Solo el texto validado de cada página sirve para búsquedas y citas. Si la instalación conserva originales, la persona puede descargar el archivo o volver a procesarlo en la misma Conversación, incluso si falló la lectura.
_Avoid_: Archivo, documento

**Copia de trabajo** (`WorkingCopy`):
Documento privado que el Oferente puede editar y revisar completo en Univer Docs a partir del texto de un documento publicado. Conserva el Adjunto original y sus Citas. El Oferente completa en la Oferta las respuestas y los precios que quiere enviar.

**Página** (`page`):
Ubicación dentro de un Adjunto, contada desde 1. Un TXT tiene una sola página.

**Cita** (`Citation`):
Evidencia propuesta: un Adjunto, una página y un extracto exacto.
_Avoid_: Referencia

**Fuente** (`Source`):
Una Cita cuyo extracto aparece en la página indicada. Prueba dónde está el texto, no que la interpretación sea correcta.
_Avoid_: Referencia verificada, origen

**Borrador** (`Draft`):
Documento editable de una Conversación. Tiene un título y contenido con formato en Univer Docs. Cada vez que la persona o el agente guarda cambios, se crea una Versión. En una Licitación o una Oferta, «en borrador» indica el estado del proceso.
_Avoid_: Documento, nota

**Versión** (`Artifact`):
Una copia guardada de un Borrador. Guardar crea una Versión nueva y nunca pisa una más reciente.
_Avoid_: Revisión, copia

### Términos compartidos por KAI y Bob

**Pendiente** (`pending`):
Dato que falta en una Licitación o una Oferta, con el rol que debe resolverlo. Ningún agente lo reemplaza por un monto, plazo, cantidad, experiencia o maquinaria inventados.
_Avoid_: Por definir, vacío, TBD

**APU** (`apu`):
Análisis de precio unitario: el desglose del precio de una Partida en Insumos, más gastos generales y utilidad como porcentajes. En una Oferta, la Cubicación es la parte de Insumos y rendimientos del APU.
_Avoid_: Desglose

**Insumo** (`supply`):
Material, mano de obra o maquinaria que compone una Partida, con su rendimiento y su precio. Cada precio guarda de dónde salió y cuándo.
_Avoid_: Recurso, ítem

**Hallazgo** (`findings`, `finding`):
En una Licitación, contradicción entre documentos o incumplimiento de una regla, con sus citas y su gravedad. Uno bloqueante impide publicar. En una Oferta, riesgo con identificador, descripción y citas de datos guardados. Solo el comité puede señalar un riesgo de admisibilidad, con un Requisito o campo obligatorio publicado. Los demás son advertencias. Los Hallazgos de una Licitación no cruzan a la Oferta.
_Avoid_: Error, alerta, observación

## Preparación de licitaciones

KAI y Abastecimiento preparan una Recompra a partir de la Licitación anterior y la publican en la plataforma. Lo que publican fija el formato que Bob llena en [Preparación de ofertas](#preparación-de-ofertas).

### El Comprador por dentro

**Abastecimiento** (`procurement`):
La unidad del Comprador que arma la Licitación.
_Avoid_: Unidad de compras, adquisiciones

**Requirente** (`requester`):
La unidad del Comprador que tiene la necesidad.
_Avoid_: Solicitante, área usuaria

**Visación** (`approvals`):
Aprobación de un rol del Comprador sobre la Licitación. Es informativa: no impide publicar.
_Avoid_: Firma, aprobación

### La Licitación

**Licitación** (`Tender`, `kai.tenders`):
El proceso de compra que KAI prepara y publica. Está en borrador hasta que se publica, y publicada no cambia.
_Avoid_: Pliego, proceso

**Recompra**:
Licitación que vuelve a contratar un servicio que el mismo Comprador ya licitó.
_Avoid_: Renovación, relicitación

**Licitación anterior** (`previousTender`):
La Licitación que una Recompra toma como fuente, con su resultado: montos, oferentes y preguntas del foro.
_Avoid_: Licitación base, plantilla, bases tipo

**Requerimiento** (`requirement`):
Lo que pide el Requirente: objetivo, alcance y exclusiones. Si contradice la Licitación anterior, manda el Requerimiento.
_Avoid_: Requisito, necesidad

**Ficha**:
Los datos estructurados de la Licitación, con las secciones de Mercado Público.
_Avoid_: Formulario, metadatos

**Bases** (`bases`):
Los textos de la Licitación: bases técnicas y bases administrativas.
_Avoid_: Pliego, documentos

**Cláusula** (`clause`):
Un texto de las Bases con su Origen.
_Avoid_: Artículo, punto

**Origen** (`origin`):
De dónde viene una Cláusula: el Requerimiento, la Licitación anterior o la norma, con su artículo. Una Cláusula de la Licitación anterior que cita el reglamento derogado queda marcada con el artículo propuesto para su Materia, o con un Pendiente del rol legal, y su texto queda como un Pendiente legal que cita su redacción anterior. Una Cláusula sobre las Partidas, el Cronograma, el plazo del contrato o el Presupuesto disponible remite a ese dato de la Licitación sin repetirlo, y su Origen guarda la redacción de la fuente con un Pendiente del rol dueño del dato, que lo confirma.
_Avoid_: Fuente, procedencia

**Materia** (`subject`):
Lo que regula una Cláusula, como el alcance, la subcontratación o las multas. Por cada Materia queda la fuente más alta: el Requerimiento, luego la norma y luego la Licitación anterior. En las garantías y las multas queda una sola Cláusula, la de la norma, con un Pendiente legal que recoge como propuesta lo que dice el Requerimiento.
_Avoid_: Sección, tema

### Qué se compra y cuánto cuesta

**Partida** (`items`):
Un componente del servicio, con unidad y cantidad.
_Avoid_: Ítem, línea

**Presupuesto referencial** (`referenceBudget`):
El monto que el Comprador estima con su APU. No se publica.
_Avoid_: Precio, presupuesto oficial

**Presupuesto disponible** (`budget`):
El monto que el Comprador publica como tope. La persona lo decide y lo confirma en la revisión final. Si cambia, debe confirmarlo de nuevo.
_Avoid_: Presupuesto referencial

**Tramo** (`procedure`):
El rango en UTM que fija el tipo de licitación y sus plazos mínimos. Registra el valor de la UTM con que se calculó, que debe ser el que el SII publica para el mes en que se publica la Licitación.
_Avoid_: Categoría, monto

**Línea adjudicable** (`awardLines`):
Lo que se adjudica a un solo Oferente. Una Licitación tiene una sola, registrada en el Tramo.
_Avoid_: Lote, ítem

**Análisis técnico y económico** (`mandatoryAnalysis`):
El análisis que el art. 31 del Reglamento exige sobre 5.000 UTM o con una evaluación de gran complejidad. El Tramo registra si es obligatorio.
_Avoid_: Evaluación compleja

**Cronograma** (`schedule`):
Las fechas de la Licitación, de la publicación a la adjudicación.
_Avoid_: Calendario, plazos

### Qué se le pide al Oferente

**Requisito** (`requisites`):
Condición que el Oferente debe cumplir o acreditar, para ofertar o para contratar.
_Avoid_: Requerimiento, exigencia

**Criterio de evaluación** (`criteria`):
Factor con ponderación y fórmula. Los Criterios de una Licitación suman 100% y comparten una regla de desempate. Un Criterio puede nombrar, con su tipo y su id, los campos de Anexo, Anexos o Secciones técnicas donde la oferta acredita su evidencia.
_Avoid_: Pauta, puntaje

**Anexo** (`annexes`):
Formulario con campos que diseña KAI y llena el Oferente. Sus campos, nombres y orden no cambian al llenarlo.
_Avoid_: Formato, planilla

**Sección técnica** (`technicalOffer`):
Un apartado que la oferta técnica debe desarrollar, ligado al Criterio que lo evalúa.
_Avoid_: Capítulo, pregunta

### Antes de publicar

**Publicar** (`publish`):
Dejar la Licitación a la vista de los Proveedores. Exige que la persona haya confirmado el Presupuesto disponible vigente, que no queden Pendientes ni Hallazgos bloqueantes, que el Presupuesto referencial corresponda a las Partidas y sus APU, que el Tramo corresponda al Presupuesto referencial y cite el artículo que la tabla de normas da para su tipo, que el Cronograma respete el plazo mínimo del Tramo, que los Criterios sumen 100%, que haya regla de desempate, que cada lugar de evidencia que nombra un Criterio diga su tipo y esté una sola vez entre los lugares de ese tipo, que un Criterio que nombra lugares nombre al menos uno, y que ningún campo de Anexo pueda llevar un precio o una cifra de una Partida, que solo lleva la oferta económica.
_Avoid_: Enviar, emitir

## Preparación de ofertas

Bob y el Oferente deciden si participan en una Licitación publicada y preparan la Oferta dentro del formato que fijó KAI. Los términos de la Licitación, como Partida, Anexo y Criterio de evaluación, se usan con el significado de [Preparación de licitaciones](#preparación-de-licitaciones).

### Quién oferta

**Oferente** (`bidder`):
El Proveedor mientras prepara o envía una Oferta.
_Avoid_: Postulante, participante

**Ficha de empresa** (`bob.company_profiles`):
Los datos que el Proveedor declara una vez: identificación, rango de monto, regiones, experiencia, maquinaria, documentos legales y los costos unitarios que paga por cada Insumo.
_Avoid_: Perfil, biblioteca

### Decidir

**Viabilidad** (`legalViability`, `economicViability`, `technicalViability`):
Juicio de Bob sobre si conviene participar, en tres áreas: legal, económica y técnica. Cada área es una parte que escribe su analista (`legal-analyst`, `financial-analyst`, `technical-analyst`): da su motivo y cita el Requisito o el dato publicado de la Licitación y el dato de la Ficha de empresa que lo responde. El veredicto de cada área sale de reglas fijas. Un Requisito queda pendiente hasta que la persona confirma que lo cumple.
_Avoid_: Match, puntuación

**Recomendación** (`recommendation`):
Lo que resulta de las tres áreas de la Viabilidad: participar, participar con pendientes o no participar. El servidor la calcula al leer la Oferta y no existe mientras falta un área. La decisión de ofertar es de la persona.
_Avoid_: Sugerencia, puntaje

### La Oferta

**Oferta** (`Offer`, `bob.offers`):
Lo que el Oferente envía: Anexos llenos, oferta técnica y oferta económica. Está en borrador hasta que se envía, y enviada no cambia.
_Avoid_: Propuesta, postulación, cotización

**Oferta técnica** (`technical`):
El texto del Oferente para cada Sección técnica de la Licitación.
_Avoid_: Propuesta técnica, memoria técnica

**Oferta económica** (`economic`):
El precio unitario del Oferente para cada Partida publicada, sin Partidas agregadas ni quitadas. Guarda también el precio de cada Insumo del APU, los gastos generales y la utilidad, que escribe `financial-analyst`.
_Avoid_: Cotización, presupuesto

**Cubicación** (`apu`):
Los Insumos y rendimientos del APU de cada Partida, que escribe `technical-analyst`. La cantidad de cada Partida es la que publica el Comprador y la Oferta no la cambia. Un precio vale mientras el Insumo conserva el tipo y la unidad con que se valorizó.
_Avoid_: Metrado, estructura de costos

**Precio publicado** (`quote`):
El precio de un Insumo que Bob encontró en una página web de Chile, con su URL y el día en que la leyó. El servidor lo sella, así nadie escribe un monto y le atribuye una página.
_Avoid_: Cotización, precio de mercado

**Duda** (`doubts`):
Algo de la Licitación que el Oferente no puede resolver con lo publicado.
_Avoid_: Consulta, pregunta del foro

**Enviar** (`submit`):
La persona entrega la Oferta al Comprador. Debe respetar el formato publicado, resolver los Pendientes, confirmar los precios y reconocer cada Hallazgo de admisibilidad con ambas Revisiones adversariales vigentes.
_Avoid_: Publicar, postular

**Revisión adversarial** (`buyerReview`, `bidderReview`):
Informe privado de Bob sobre la Oferta. El comité evaluador simulado revisa lo que recibiría el Comprador. La empresa revisa costos y compromisos. Cada informe identifica la escritura del Historial que leyó y pierde vigencia al cambiar la preparación.

**Etapa** (`preparation`):
Preparación por área, sin iniciar, con pendientes o lista según sus partes y las reglas de «Para enviar». La Etapa financiera abarca la Viabilidad económica y la Oferta económica. Un chequeo pendiente de Viabilidad no impide completar la Etapa.
