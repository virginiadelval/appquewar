# Quewar Outdoors

Aplicación para GitHub Pages con acceso por usuario y rol. La interfaz está separada en `index.html`, `css/`, `js/` e `img/`. Google Apps Script valida las sesiones y permisos, y administra los datos privados de Google Drive.

## Estructura

- `index.html`: estructura de la interfaz.
- `css/styles.css`: estilos.
- `js/app.js`: lógica de la aplicación.
- `js/config.js`: URL pública de la implementación de Apps Script.
- `img/`: logo e imágenes de productos.
- `Code.gs` y `bridge.html`: backend y pasarela de mensajes de Apps Script.
- `appsscript.json`: manifiesto del proyecto de Apps Script.

## Publicar en GitHub Pages

1. En GitHub, abre **Settings → Pages**.
2. Selecciona la rama `main` y la carpeta raíz (`/`).
3. Configura Apps Script y una carpeta privada de Drive siguiendo [INSTALACION_GOOGLE_APPS_SCRIPT.md](./INSTALACION_GOOGLE_APPS_SCRIPT.md).
4. Pega la URL de la aplicación web que termina en `/exec` en `gasWebAppUrl` dentro de `js/config.js`.
5. Guarda y sube los cambios. La web quedará en `https://virginiadelval.github.io/appquewar/`.

El origen de GitHub Pages y `allowedParentOrigin` en `bridge.html` deben coincidir. Configura una URL válida en `js/config.js` para habilitar el login; sin ella, la aplicación permanece bloqueada.

## Privacidad

El repositorio y el código frontend son públicos. No guardes en él el ID de la carpeta de Drive, `ADMIN_SETUP_KEY` ni datos personales. Configura `DRIVE_FOLDER_ID` y `ADMIN_SETUP_KEY` en las propiedades del proyecto de Apps Script; la planilla `usuarios` y la base de pedidos se crean en la carpeta privada. Despliega la aplicación web con acceso **Cualquier persona, incluso anónimos** para que los usuarios puedan llegar al login: las llamadas a datos requieren una sesión válida y el backend controla los permisos. Consulta [INSTALACION_GOOGLE_APPS_SCRIPT.md](./INSTALACION_GOOGLE_APPS_SCRIPT.md) antes de desplegar.

No publiques las copias antiguas `Code.txt` e `index_old.html`; contienen una configuración anterior con el ID de Drive. El calendario de la aplicación es interno y no se sincroniza con Google Calendar.
