# Quewar Outdoors

La aplicación de producción se sirve desde Google Apps Script y usa `google.script.run` directamente para autenticación, permisos y persistencia en Drive/Sheets. Los pedidos y sus productos se guardan en la planilla de control, en las pestañas `Pedidos` y `DetallePedidos`; productos, stock, insumos, gastos y configuración siguen en el JSON privado de Drive. GitHub Pages conserva una demo local; al abrir la URL normal redirige al web app configurado en `js/config.js`.

El primer administrador se configura una sola vez con la clave de instalación. Después, los usuarios ingresan con sus credenciales y solo un administrador puede crear cuentas nuevas o activar/desactivar cuentas existentes. Un administrador no puede desactivar su propia cuenta. No hay registro público.

## Backend de Google Apps Script

El código fuente sincronizado está en `gas/Code.gs`, `gas/Index.html`, `gas/AppScript.html`, `gas/Stylesheet.html`, `gas/bridge.html` y `gas/appsscript.json`. La página y el código se sirven desde Apps Script y usan `google.script.run` directamente; el logo y las imágenes de productos se cargan desde GitHub Pages. `AppScript.html` debe conservar sus etiquetas `<script>` y `Stylesheet.html` sus etiquetas `<style>`: al cambiar `js/app.js` o `css/styles.css`, reemplaza solo el contenido dentro de esas etiquetas para mantener ambos archivos HTML válidos. La integración usa la planilla configurada en `ORDERS_SPREADSHEET_ID`; crea automáticamente las pestañas y encabezados `Pedidos` y `DetallePedidos` cuando no existen, y migra los pedidos existentes desde el JSON de Drive una sola vez. La cuenta que ejecuta la implementación debe tener acceso de edición a esa planilla. El manifiesto declara los alcances de Drive y Sheets requeridos. Guarda todos los archivos de `gas/` en Apps Script, autoriza los permisos como propietaria y crea una nueva implementación. Si la URL `/exec` cambia, actualízala en `js/config.js` y publica GitHub Pages. Las credenciales y propiedades del script se configuran directamente en Apps Script y no deben guardarse en este repositorio.

La pestaña `Pedidos` usa las columnas `id`, `fechaCreacion`, `fechaEntrega`, `cliente`, `whatsapp`, `envio`, `adelanto`, `total`, `estado`, `notas` y `creadoPor`. `DetallePedidos` usa `pedidoId`, `productoId`, `producto`, `cantidad`, `precioUnitario`, `colorNotas` y `subtotal`. No edites los encabezados: el servidor los valida antes de leer o guardar.

## Demostración local

Para compartir una vista de demostración sin inicio de sesión, añade `?demo=1` al enlace de GitHub Pages. Este modo usa los datos iniciales de ejemplo y guarda los cambios solo en el navegador de quien lo abre; no accede ni sincroniza datos con Google Drive. El enlace normal conserva el acceso por usuario.

