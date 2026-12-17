# Qori Talento — MVP

MVP académico de reclutamiento organizado en ocho módulos (M01–M08). El proyecto separa el frontend y el backend en dos aplicaciones npm independientes:

- **Backend:** Node.js + Express 5 + TypeScript (ESM), con arquitectura de cuatro capas por módulo.
- **Frontend:** Astro 6 + TypeScript + Tailwind CSS v4 + Flowbite; compilación estática.
- **Base de datos:** MySQL 8.0+ o MariaDB 10.6+ (InnoDB).
- **API:** REST JSON bajo `/api/v1`, documentada con OpenAPI/Swagger.

**Estado de la copia local — 16 de diciembre de 2026:** los ocho módulos M01–M08 cuentan con implementación de API y frontend dentro del alcance documentado. Esto no significa que todos los requisitos del MVP estén cerrados: siguen pendientes validaciones de rúbrica, precisión, umbrales, retención y evaluación IHC integral. Consulta [requerimientos](docs-mvp/REQUERIMIENTOS.md), [reglas de negocio](docs-mvp/REGLAS-NEGOCIO.md) y [evidencias de progreso](docs-mvp/PROGRESO.md).

| Módulo | Funciones implementadas |
|---|---|
| M01 — Usuarios | Registro de postulantes/reclutadores, sesión, permisos y perfil. |
| M02 — Ofertas | Creación, requisitos, publicación, edición, cierre y consulta de ofertas. |
| M03 — Postulaciones | Postulación a ofertas, carga privada de CV y consulta de postulaciones. |
| M04 — CV | Extracción de texto de PDF, propuesta de perfil, corrección y confirmación por el postulante. |
| M05 — Exámenes | Editor de pruebas, publicación, intentos, respuestas, envío y cierre por tiempo. |
| M06 — Evaluación | Comparación con evidencia, asistencia IA indicativa y revisión humana. |
| M07 — Selección | Resultados, comparación y decisiones humanas sobre postulaciones. |
| M08 — Seguimiento | Estado e historial del proceso para el postulante. |

Los endpoints disponibles se documentan en [Backend/openapi-implemented.yaml](Backend/openapi-implemented.yaml) y Swagger (`/api-docs/`). [El borrador OpenAPI](contratos/openapi-3.1-draft.yaml) y [API-PREVISTA](docs-mvp/API-PREVISTA.md) describen el contrato planeado, no el inventario de operaciones implementadas. El estado local puede incluir cambios aún no publicados en Railway.

## Requisitos previos

- **Node.js >= 24.0.0** y npm para trabajar con ambos proyectos. El backend declara un mínimo de 20.19.0, pero el frontend exige 24.0.0. Verifica con `node -v` y `npm -v`.
- **MySQL 8.0+ o MariaDB 10.6+** en ejecución.
- Un cliente MySQL (`mysql`) disponible en la terminal.
- Git (opcional, solo si vas a clonar el repositorio).

No existe un `package.json` en la raíz ni workspaces: las dependencias se instalan por separado dentro de `Backend/` y `Frontend/`.

En Windows, si PowerShell bloquea `npm.ps1` o `npx.ps1`, utiliza `npm.cmd` y `npx.cmd` con los mismos argumentos, sin cambiar la política de ejecución.

## Estructura del proyecto

```text
QoriTalento_MVP/
├── Backend/                  # API Express + TypeScript
│   ├── src/
│   │   ├── config/           # variables de entorno
│   │   ├── modules/          # auth, ofertas, postulaciones, cv, examenes,
│   │   │                    # evaluacion, seleccion, seguimiento y system
│   │   ├── shared/           # conexión MySQL y utilidades
│   │   ├── app.ts            # montaje de rutas y Swagger
│   │   └── server.ts         # punto de composición e inyección
│   ├── tests/                # pruebas Vitest + Supertest
│   ├── openapi-implemented.yaml
│   └── package.json
├── Frontend/                 # Astro + Tailwind + Flowbite
│   ├── src/
│   │   ├── layouts/
│   │   ├── modules/
│   │   ├── pages/
│   │   └── styles/
│   ├── tests/                # scripts de navegador con Playwright
│   └── package.json
├── database/                 # esquema completo y cargas de demostración
│   ├── 01_schema_unified.sql # estructura completa (27 tablas)
│   ├── 02_seed_1000.sql      # 1000 registros ficticios entre tablas
│   └── 03_seed_resultados_1000_postulantes.sql # carga adicional para resultados
├── contratos/                # OpenAPI planeado
├── docs-mvp/                 # requerimientos, reglas, arquitectura y progreso
├── deploy/railway/README.md   # despliegue, copia/importación y configuración de IA
├── Dockerfile                # compila ambos proyectos y sirve web + API con Express
└── AGENTS.md                 # guía para agentes de IA
```

## 1. Preparar la base de datos

Para una instalación nueva, `database/01_schema_unified.sql` crea `qori_talento` con sus **27 tablas**, índices y relaciones. Después, si se necesitan datos de demostración, `database/02_seed_1000.sql` añade **1000 registros ficticios**. Las cargas de demostración son opcionales y no se ejecutan al iniciar la aplicación.

El esquema usa `CREATE TABLE IF NOT EXISTS` y conserva los datos existentes, pero **no actualiza tablas antiguas**. Las migraciones históricas se retiraron de la carpeta para evitar confundirlas con la instalación completa; permanecen en el historial de Git. Una base de una versión anterior necesita una migración específica y revisión de su estructura antes de usar el backend actualizado.

### 1.1 Aplicar el esquema

Desde la raíz del proyecto:

```bash
mysql -u root -p < database/01_schema_unified.sql
```

> **PowerShell:** `cmd /c "mysql -u root -p < database\01_schema_unified.sql"`.
> Si tu cliente no acepta la redirección, entra con `mysql -u root -p` y ejecuta `SOURCE C:/ruta/a/QoriTalento_MVP/database/01_schema_unified.sql;`.

Después, para cargar los datos ficticios de desarrollo:

```bash
mysql -u root -p < database/02_seed_1000.sql
```

> **PowerShell:** `cmd /c "mysql -u root -p < database\02_seed_1000.sql"`.
> En el cliente MySQL: `SOURCE C:/ruta/a/QoriTalento_MVP/database/02_seed_1000.sql;`.

En HeidiSQL, abre el archivo completo `02_seed_1000.sql` en una pestaña nueva de consulta y ejecútalo con F9. Incluye `DELIMITER ^^` para separar correctamente el procedimiento; no ejecutes solo una selección ni lo pegues en el editor de procedimientos.

El seed requiere permisos de creación/ejecución/eliminación de su procedimiento, además de DML; usar la cuenta de instalación. La cuenta de aplicación conserva permisos mínimos. La carga es transaccional y su marca de auditoría impide duplicar el lote si se repite. Los 1000 registros se distribuyen entre tablas; incluyen **24 usuarios**, no 1000 usuarios. Los correos son ficticios bajo `@demo.qoritalento.test`.

#### Credenciales de prueba

Disponibles después de ejecutar `02_seed_1000.sql`. El script adicional `03_seed_resultados_1000_postulantes.sql` reutiliza estas cuentas y conserva sus contraseñas.

- **Reclutador — María Paredes:** correo `reclutador1@demo.qoritalento.test`, contraseña `QoriDemo2026!`.
- **Postulante — Valeria Paredes:** correo `postulante01@demo.qoritalento.test`, contraseña `QoriDemo2026!`.

No hay una cuenta administradora implementada. También existen `reclutador2` a `reclutador4` y `postulante02` a `postulante20`, todos bajo `@demo.qoritalento.test` y con la misma contraseña. Las 999 cuentas adicionales del script `03` también usan `QoriDemo2026!`. Los usuarios anteriores a estas cargas conservan sus propias credenciales.

### 1.2 Crear el usuario de la aplicación

Copia y ejecuta en el cliente MySQL, cambiando `TU_PASSWORD_LOCAL` por tu contraseña:

```sql
CREATE USER IF NOT EXISTS 'qori_app'@'localhost' IDENTIFIED BY 'TU_PASSWORD_LOCAL';
GRANT SELECT, INSERT, UPDATE, DELETE ON qori_talento.* TO 'qori_app'@'localhost';
FLUSH PRIVILEGES;
```

> Usa el host correcto (`localhost` o `127.0.0.1`) según tu servidor. No uses `%` sin revisar el acceso.

### 1.3 Comprobar (opcional)

```bash
mysql -u root -p -e "SELECT COUNT(*) AS tablas FROM information_schema.tables WHERE table_schema='qori_talento' AND table_type='BASE TABLE';"
```

Debe devolver **27** en una instalación nueva. El script no migra ni altera tablas existentes: cualquier cambio de esquema requiere un script aparte.


### 1.4 DNI en el perfil

El perfil requiere la columna opcional `users.dni`. Antes de iniciar el backend, selecciona la base configurada en `Backend/.env` y comprueba si ya existe:

```sql
SHOW COLUMNS FROM users LIKE 'dni';
```

El esquema completo ya incluye `users.dni CHAR(8) NULL`. Si no aparece, la base corresponde a una versión anterior: revisar su estructura y preparar la migración necesaria, o recuperar la migración histórica desde Git. Volver a ejecutar el esquema completo no añade columnas a una tabla existente. No se requiere conceder `ALTER` al usuario de la aplicación. El DNI se guarda como texto para conservar ceros iniciales y su formato no verifica la identidad de la persona.

### 1.5 Carga adicional: 1000 postulantes en Resultados y comparación

Después de cargar `02_seed_1000.sql`, puedes ejecutar **opcionalmente** `database/03_seed_resultados_1000_postulantes.sql` completo. En HeidiSQL, ábrelo en una pestaña nueva de consulta y pulsa F9. Usa la misma cuenta de instalación con permisos para procedimientos.

Esta carga agrega **999 usuarios nuevos** y reutiliza `postulante01@demo.qoritalento.test`: la oferta principal **Desarrollador/a Frontend** tendrá 1000 personas distintas, 200 por estado (`PENDING`, `IN_REVIEW`, `SHORTLISTED`, `ADVANCES`, `NOT_ADVANCES`). Agrega otras cuatro ofertas con una postulación de esa misma cuenta para mostrar los cinco estados. Son **1004 postulaciones nuevas**, además de sus documentos, perfiles, pruebas, revisiones y eventos; no equivale al lote de 1000 filas del script anterior.

Los nombres y textos profesionales no incluyen sufijos de demostración. Se normalizan únicamente los nombres originales de las dos cuentas principales del seed base, si aún conservan esos valores; no se cambian sus contraseñas. Los datos siguen siendo sintéticos y quedan identificados en el archivo y en auditoría. Los correos adicionales usan el dominio reservado `@correo.qoritalento.test`. No se ejecuta IA, no se generan rankings ni se decide automáticamente por puntaje. La carga es transaccional y repetirla conserva los cambios realizados desde la aplicación.

Para recorrer el flujo, usa dos sesiones de navegador independientes:

1. Como **reclutador**, entra con `reclutador1@demo.qoritalento.test` y contraseña `QoriDemo2026!`. En **Resultados y comparación**, selecciona **Desarrollador/a Frontend**. Revisa las 50 páginas, filtra estados y busca **Valeria Paredes**. Su postulación principal empieza en revisión y conserva disponibles los siguientes pasos.
2. Como **postulante**, entra con `postulante01@demo.qoritalento.test` y la misma contraseña. En **Mis postulaciones** verás los cinco casos nuevos. En **Diseñador/a de Interfaces**, abre el CV para revisar y confirmar el perfil pendiente. En **Mis exámenes**, inicia y envía la prueba de **Desarrollador/a Frontend**.
3. Vuelve al reclutador, abre la evaluación de Valeria, revisa los tres requisitos con evidencia y guarda la revisión. Consulta sus resultados y registra **Preseleccionado**; recarga el seguimiento del postulante para ver el cambio. Después puedes registrar **Avanza** o **No avanza**. La decisión final no admite reversión.

## 2. Configurar y ejecutar el backend

```powershell
cd Backend
Copy-Item .env.example .env
```

En Bash/macOS/Linux:

```bash
cd Backend
cp .env.example .env
```

Edita `Backend/.env` y coloca la contraseña real de `qori_app`:

```dotenv
NODE_ENV=development
PORT=3001
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=qori_app
DB_PASSWORD=TU_PASSWORD_LOCAL
DB_NAME=qori_talento
SESSION_IDLE_MINUTES=30
AI_PROVIDER=ollama
GROQ_API_KEY=
```

Instala dependencias y arranca:

```powershell
npm install
npm run dev
```

El backend queda disponible en `http://127.0.0.1:3001`. El ejemplo anterior selecciona Ollama local; reemplaza las variables de IA copiadas de `.env.example` según el proveedor que vayas a usar. La revisión manual sigue disponible si falla la asistencia; consulta la sección de IA más abajo.

### Endpoints de comprobación

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/health` | Estado de la API; funciona aunque MySQL esté caído. |
| `GET` | `/api/v1/system/health` | Estado de la API bajo el prefijo versionado. |
| `GET` | `/api/v1/system/db-check` | Ejecuta `SELECT 1` contra MySQL. **Solo en desarrollo** (`NODE_ENV !== production`). |
| `GET` | `/api-docs/` | Swagger con los endpoints realmente implementados. |

`/api/v1/system/db-check` responde `503` con un error estructurado si MySQL no está disponible; nunca expone credenciales ni detalles internos.

> Ejecuta siempre el backend desde la carpeta `Backend/`: Swagger resuelve `openapi-implemented.yaml` usando `process.cwd()`.

### Variables de entorno

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `NODE_ENV` | `development` | En `production` no se monta `db-check`. |
| `PORT` | `3001` | Puerto HTTP del backend. |
| `HOST` | `127.0.0.1` en desarrollo; `0.0.0.0` en producción | Dirección de escucha. |
| `FRONTEND_DIST` | Sin definir | Directorio del build estático servido por Express; Docker lo configura. |
| `SESSION_IDLE_MINUTES` | `30` en desarrollo | Tiempo de inactividad de sesión; obligatorio explícitamente en producción. |
| `DB_HOST` | `127.0.0.1` | Host de MySQL/MariaDB. |
| `DB_PORT` | `3306` | Puerto de MySQL/MariaDB. |
| `DB_USER` | `qori_app` | Usuario de aplicación. |
| `DB_PASSWORD` | *(vacío)* | Contraseña local; nunca se versiona. |
| `DB_NAME` | `qori_talento` | Nombre de la base de datos. |
| `AI_PROVIDER` | `groq` si hay clave; de lo contrario `ollama` | Selección explícita opcional: `groq` u `ollama`. |
| `GROQ_API_KEY` | Sin definir | Clave privada necesaria al seleccionar Groq. |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Modelo usado por el adaptador Groq; debe admitir el esquema de salida requerido. |

La tabla describe los valores del código cuando la variable no está definida. `Backend/.env.example` incluye una plantilla de Groq: su clave de ejemplo debe sustituirse por una real o dejarse vacía al seleccionar Ollama. Nunca subas `.env`, claves ni copias de la base de datos a Git.

## 3. Configurar y ejecutar el frontend

En otra terminal:

```powershell
cd Frontend
npm install
npm run dev
```

Abre `http://127.0.0.1:3009/` o la dirección que indique Astro si el puerto está ocupado. La página de inicio permite entrar como reclutador o postulante. El registro conserva el rol de la URL y lo sincroniza con el selector, el resumen y el endpoint correspondiente.

En desarrollo, el proxy `/api` de `Frontend/astro.config.mjs` envía las peticiones a `http://127.0.0.1:3001`; mantén el backend en otra terminal. Para el despliegue con Docker, Express sirve el frontend compilado y la API en el mismo origen. Los detalles están en la sección de despliegue.

## 4. Verificación y pruebas

### Backend

```powershell
cd Backend
npm run check   # tsc --noEmit
npm test        # Vitest + Supertest (no requiere MySQL)
npm run build   # compila a dist/
```

- Un archivo de prueba: `npx vitest run tests/system.test.ts`
- Un caso concreto: `npx vitest run -t "texto del caso"`
- Orden recomendado: `npm run check` -> `npm test` -> `npm run build`.
- `npm run check` **no** typechequea la carpeta `tests/` (excluida en `tsconfig.json`).
- Para ejecutar la versión compilada: `npm start` (desde `Backend/`).

Las pruebas MySQL son optativas y se habilitan con `TEST_MYSQL=1`; requieren una base preparada y sus credenciales. No son necesarias para la suite habitual con repositorios falsos. Revisa el archivo concreto antes de ejecutar pruebas que escriban datos.

### Frontend

```powershell
cd Frontend
npm run check   # astro check
npm run build   # genera dist/
npm run preview # sirve la build localmente
```

Existen scripts de navegador con Playwright en `Frontend/tests/`. Se ejecutan directamente con Node; no hay un comando `npm test` de frontend ni un linter configurado. Por ejemplo, con la web levantada en otra terminal:

```powershell
node tests/registro-rol.browser.mjs http://127.0.0.1:3009
node tests/evaluacion.browser.mjs http://127.0.0.1:3009
```

Estos dos scripts simulan la API y no crean cuentas ni evaluaciones reales. Usan Google Chrome instalado (`channel: 'chrome'`). Otros scripts pueden requerir Chromium de Playwright, una URL mediante variable de entorno, credenciales o datos preparados: revisa su encabezado antes de ejecutarlos. Para los que utilizan Chromium de Playwright, instala el navegador con `npx playwright install chromium`.

Para comprobar el rol en el resultado estático, ejecuta primero `npm run build`, levanta `npm run preview` en otra terminal y pasa al script `registro-rol.browser.mjs` la URL que anuncie Astro. Sus capturas se guardan en `.impeccable/review/registro-rol/` a 1440/390 px en claro y oscuro.

La última verificación local del 16 de diciembre de 2026 completó los checks y builds de ambos proyectos, 178 pruebas backend aprobadas (10 MySQL optativas omitidas) y la regresión de registro en navegador. La evidencia detallada está en [PROGRESO.md](docs-mvp/PROGRESO.md).

## 5. Asistencia IA y revisión humana

El módulo de evaluación admite dos proveedores configurados únicamente en el backend:

- **Ollama local:** `AI_PROVIDER=ollama` y `GROQ_API_KEY` vacía. Requiere Ollama disponible en `http://127.0.0.1:11434` con el modelo `qwen2.5:7b-instruct` descargado. El adaptador utiliza esa dirección y ese modelo fijos.
- **Groq para la demostración con perfiles ficticios:** `AI_PROVIDER=groq`, `GROQ_API_KEY` con la clave privada real y, opcionalmente, `GROQ_MODEL` (predeterminado `openai/gpt-oss-20b`). Seleccionar Groq sin clave impide el arranque. No expongas la clave en el frontend.

Sin `AI_PROVIDER`, una clave Groq no vacía selecciona Groq; de lo contrario se usa Ollama. Un fallo del proveedor permite continuar con la revisión manual y no cambia automáticamente de proveedor.

El CV se procesa como **PDF digital con texto**, mediante extracción clásica, sin OCR ni IA generativa para extraerlo. La asistencia IA compara requisitos con fuentes profesionales del perfil confirmado; sus sugerencias requieren revisión humana y no deciden contrataciones ni cambios de estado automáticamente. Los documentos se almacenan de forma privada. Consulta las [reglas y decisiones pendientes](docs-mvp/REGLAS-NEGOCIO.md).

## 6. Despliegue con Docker y Railway

El `Dockerfile` raíz usa Node 24, instala y compila cada proyecto por separado y genera una imagen que ejecuta Express. Express sirve `Frontend/dist` y `/api/v1` en el mismo dominio; no se necesita CORS entre la web y la API para este despliegue.

En Railway se utiliza un servicio de aplicación desde la raíz del repositorio y un servicio MySQL con almacenamiento persistente. La configuración incluye `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3009`, `SESSION_IDLE_MINUTES`, la conexión privada a MySQL con `qori_app` y las variables del proveedor IA. Docker define `FRONTEND_DIST=/app/Frontend/dist`. Configura `/health` como healthcheck y 3009 como puerto de destino; la URL pública usa HTTPS sin añadir ese puerto.

La imagen no instala Ollama ni descarga modelos: `127.0.0.1:11434` dentro del contenedor corresponde al propio contenedor. La guía de Railway configura Groq para la demostración con perfiles ficticios.

El despliegue, las variables y la transferencia de datos se detallan en [deploy/railway/README.md](deploy/railway/README.md). Los comandos `npm run db:export` y `npm run db:import` se ejecutan desde `Backend/`; consulta esa guía antes de importar. La importación exige una base vacía y verifica el manifiesto y los PDF. No se ejecutan seeds automáticamente al desplegar. Los cambios locales deben publicarse en la rama desplegada para que Railway los incorpore.

## Solución de problemas

- **`db-check` devuelve `503`:** confirma que MySQL está en ejecución, que `DB_PASSWORD` es correcta y que el usuario existe para el host usado. Prueba `mysql -u qori_app -p -h 127.0.0.1`.
- **`EADDRINUSE` en el puerto 3001 o 3009:** revisa qué proceso utiliza el puerto. `PORT` en `Backend/.env` cambia el puerto del backend; si lo cambias, actualiza también el proxy en `Frontend/astro.config.mjs`. Para el frontend, revisa la URL anunciada por Astro.
- **Swagger da error o no encuentra el YAML:** inicia el backend desde `Backend/`, no desde la raíz del repositorio.
- **PowerShell rechaza `<`:** usa `cmd /c "mysql -u root -p < database\01_schema_unified.sql"` o el comando `SOURCE` dentro del cliente MySQL.
- **`npm install` falla en la raíz:** no hay `package.json` raíz. Ejecuta la instalación dentro de `Backend/` o `Frontend/`.
- **Fallan las peticiones `/api` desde el frontend:** en desarrollo, verifica que el backend esté corriendo en `127.0.0.1:3001`. En Docker, verifica `FRONTEND_DIST` y que la API responda en el mismo origen. `/health` por sí solo no confirma acceso a MySQL.
- **La asistencia IA falla:** revisa el proveedor y sus variables. Para Groq sustituye la clave de ejemplo por una válida; para Ollama comprueba el servicio local y el modelo. Puedes continuar con la revisión manual.
- **El backend no inicia en producción:** configura explícitamente `SESSION_IDLE_MINUTES` y comprueba las variables de IA y puertos.
- **Versión de Node incorrecta:** usa Node >= 24.0.0 para ambos proyectos; el mínimo declarado por el backend por separado es 20.19.0.
