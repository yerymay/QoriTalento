# Despliegue de Qori Talento en Railway

Se despliegan dos servicios dentro del mismo proyecto: **MySQL** y **Qori Talento**.
El Dockerfile raíz compila los dos proyectos npm independientes y sirve el build estático
de Astro desde Express. La web y `/api/v1` comparten dominio HTTPS y cookie; no requieren
CORS, dominios cruzados ni el proxy de desarrollo de Astro. No se agrega un package.json raíz.

## 1. Copia de la base actual

Desde `Backend/`, con MySQL disponible y las credenciales locales en `.env`:

```powershell
npm.cmd run db:export
```

Genera `storage/backups/qoritalento-<fecha>-<identificador>.sql` y su manifiesto `.sql.json`.
Incluye esquema, datos, cuentas con sus hashes, sesiones, evaluaciones y los PDF privados
de `cv_private_data`. No copia los usuarios/permisos internos del servidor de base de datos.
No ejecuta los seeds: conserva los datos que realmente existen.

La copia se obtiene con una transacción consistente de tablas InnoDB y blobs en hexadecimal.
El manifiesto incluye SHA-256 del SQL, filas por tabla y SHA-256 de cada PDF. Ambos archivos
se necesitan al importar. `storage/` está excluido de Git y de la imagen Docker. La copia
contiene información privada y debe conservarse fuera del repositorio.

Clientes admitidos: `mysqldump` y `mysql` instalados en PATH, MySQL Server 8.0 en su ruta
estándar de Windows o XAMPP. Para otras rutas, definir `MYSQLDUMP_PATH` y `MYSQL_PATH`.
Las contraseñas se pasan mediante un archivo temporal que se elimina al terminar,
sin incluirlas en argumentos ni mostrarlas en la salida.

## 2. Crear el proyecto y MySQL

1. En Railway, crear un proyecto vacío llamado **Qori Talento**.
2. Añadir un servicio **MySQL** con ese nombre. Mantener su volumen persistente.
3. Esperar a que arranque y obtener sus datos de conexión externa en Networking/Connect.
   Si la base solo tiene acceso privado, habilitar temporalmente TCP Proxy para importar
   desde la computadora. El host público y el puerto asignado son diferentes del host
   interno y del puerto 3306.
4. Revisar el costo y los recursos en Railway antes de iniciar los servicios. No se
   presupone que la base o el alojamiento de IA sean gratuitos.

## 3. Importar la copia en una base vacía

Desde `Backend/`:

```powershell
Copy-Item .env.example .env.railway
```

Editar **solo `.env.railway`** con los datos externos de la base de Railway:

```dotenv
DB_HOST=<host público del TCP Proxy>
DB_PORT=<puerto público asignado>
DB_USER=<usuario administrador de Railway para la importación>
DB_PASSWORD=<contraseña de ese usuario>
DB_NAME=<valor de MYSQLDATABASE>
```

No reemplazar el `.env` local. `.env.railway` está ignorado por Git y Docker.
Conservar el SQL y su `.sql.json` juntos. Ejecutar, sustituyendo el nombre real:

```powershell
npm.cmd run db:import -- --env-file=.env.railway --file=../storage/backups/qoritalento-<fecha>-<identificador>.sql
```

El importador rechaza cualquier base con tablas existentes antes de escribir, comprueba
el SHA-256 del SQL y verifica filas y PDF después de cargar. El archivo no contiene
`DROP TABLE`, `CREATE DATABASE` ni `USE`: la conexión define el destino.
No se carga automáticamente al arrancar ni se vuelve a ejecutar en cada despliegue.
Si falla a mitad de la carga, no reintentar sobre las tablas parciales; revisar el problema
y usar otra base vacía. La base original no se modifica.

## 4. Crear el usuario de aplicación

En una conexión administrativa de MySQL de Railway (por ejemplo, Workbench), crear un
usuario separado para la aplicación. Sustituir `railway` por el valor real de MYSQLDATABASE
y la contraseña por una nueva contraseña fuerte:

```sql
CREATE USER 'qori_app'@'%' IDENTIFIED BY '<contraseña nueva de la aplicación>';
GRANT SELECT, INSERT, UPDATE, DELETE ON `railway`.* TO 'qori_app'@'%';
```

El backend usa `qori_app`; no el usuario administrador utilizado para importar.
No reutilizar contraseñas de la base local. No escribir credenciales reales en este archivo.

## 5. Desplegar la aplicación

El repositorio es `https://github.com/yerymay/QoriTalento_MVP`. Antes de desplegar desde
GitHub, los cambios de Docker, backend y documentación deben estar en la rama elegida.
Una copia que solo existe localmente todavía no estará disponible para Railway.

1. Añadir al mismo proyecto un servicio desde ese repositorio, llamado **Qori Talento**.
2. Usar la raíz del repositorio `/`, sin seleccionar `/Backend` ni `/Frontend`.
   Railway detecta el **Dockerfile raíz**. No establecer comandos de build o inicio
   que sustituyan sus etapas o su `CMD`.
3. En Variables del servicio de aplicación, configurar:

```dotenv
NODE_ENV=production
HOST=0.0.0.0
PORT=3009
SESSION_IDLE_MINUTES=30
DB_HOST=${{MySQL.MYSQLHOST}}
DB_PORT=${{MySQL.MYSQLPORT}}
DB_NAME=${{MySQL.MYSQLDATABASE}}
DB_USER=qori_app
DB_PASSWORD=<contraseña nueva del usuario qori_app>
```

`MySQL` debe coincidir con el nombre del servicio de base de datos. `FRONTEND_DIST` está
definido en la imagen Docker. Por preferencia del proyecto, configurar explícitamente
`PORT=3009` en Railway; la imagen también lo usa por defecto. Express lee esta variable.
Esto corresponde al puerto interno del contenedor: la URL pública usa HTTPS normalmente,
sin añadir `:3009`.
Las referencias internas son para la aplicación; no sirven para importar desde la PC.

4. Configurar **Healthcheck Path** como `/health`.
5. Desplegar y generar el dominio en Settings → Networking → Public Networking.
   Configurar **Target Port = 3009** para que coincida con el puerto de la aplicación.
6. Comprobar `/`, `/login/`, `/api-docs/` e iniciar sesión con las cuentas importadas.
   Revisar ofertas, postulaciones y apertura de un PDF con la cuenta propietaria.
7. Retirar el acceso público TCP de MySQL si ya no se necesita. La aplicación seguirá
   comunicándose con MySQL por la red privada. Configurar las copias de seguridad de Railway.

`/health` prueba que Express está activo, incluso si MySQL está caído. Para verificar la
base se necesita una operación real, como iniciar sesión y consultar ofertas.
`/api/v1/system/db-check` está deshabilitado en producción por diseño.

## 6. Alcance de la IA

Ollama está configurado actualmente en `http://127.0.0.1:11434` con
`qwen2.5:7b-instruct`. Dentro del contenedor esa dirección no es la computadora local.
La imagen no instala Ollama ni descarga el modelo. La asistencia IA devolverá su error
controlado de indisponibilidad hasta que se prepare su alojamiento; la revisión manual
se mantiene disponible. Este despliegue no introduce otro proveedor ni rankings IA.

## Verificación local realizada el 6 de diciembre de 2026

- Exportación desde MariaDB 12.2.2: **27 tablas, 18.657 filas, 1.066 PDF**; SQL de
  **11.061.826 bytes**, con manifiesto y hashes individuales de PDF.
- Restauración real en MySQL 8.0.46 temporal: filas y SHA-256 de los 1.066 PDF coinciden.
- Reintento sobre el destino con datos: rechazado antes de escribir.
- Arranque de `dist/server.js` con `NODE_ENV=production` y el build real de Astro:
  web, Swagger, registro de prueba, inicio de sesión, cookie Secure/HttpOnly, sesión,
  lectura de ofertas y rechazo de acceso a rutas de otro rol. Se usó un `qori_app`
  temporal limitado a SELECT/INSERT/UPDATE/DELETE. No se modificó la base original.
- Backend: check, 159 pruebas aprobadas, 10 pruebas MySQL optativas omitidas y build.
- Frontend: check (143 archivos, sin errores/advertencias/hints) y build (24 páginas).
- Docker no se construyó localmente porque Docker no está instalado. La prueba del
  servidor de producción no sustituye la comprobación del build Linux en Railway.
- Todavía no se creó un proyecto ni se importó o desplegó nada en Railway.

Para repetir la prueba aislada con el servidor MySQL 8 instalado, desde `Backend/`:

```powershell
node scripts/verify-migration.local.mjs ../storage/backups/<archivo>.sql
```

La prueba crea una instancia temporal en `storage/verification/`, verifica el importador
y el servidor, guarda `<archivo>.sql.verification.json` y limpia la instancia temporal.
No apuntar esta prueba a un servicio existente: administra exclusivamente su instancia
local y no requiere las credenciales de la base original.

Referencias oficiales: [MySQL](https://docs.railway.com/databases/mysql),
[Dockerfile](https://docs.railway.com/builds/dockerfiles),
[dominio público](https://docs.railway.com/networking/public-networking).
