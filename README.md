# Quewar Outdoors

Aplicación para GitHub Pages con acceso por usuario y rol. La interfaz está separada en `index.html`, `css/`, `js/` e `img/`. Google Apps Script valida las sesiones y permisos, y administra los datos privados de Google Drive.

El primer administrador se configura una sola vez con la clave de instalación. Después, los usuarios ingresan con sus credenciales y solo un administrador puede crear cuentas nuevas o activar/desactivar cuentas existentes. Un administrador no puede desactivar su propia cuenta. No hay registro público.

## Backend de Google Apps Script

El código fuente sincronizado está en `gas/Code.gs` y `gas/bridge.html`. Para aplicar cambios del backend, actualiza ambos archivos en el proyecto de Apps Script y crea una nueva implementación. Publica el frontend después de que esa implementación esté activa. Las credenciales y propiedades del script se configuran directamente en Apps Script y no deben guardarse en este repositorio.

## Demostración local

Para compartir una vista de demostración sin inicio de sesión, añade `?demo=1` al enlace de GitHub Pages. Este modo usa los datos iniciales de ejemplo y guarda los cambios solo en el navegador de quien lo abre; no accede ni sincroniza datos con Google Drive. El enlace normal conserva el acceso por usuario.

