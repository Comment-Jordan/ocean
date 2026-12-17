# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

## Publicar en GitHub Pages

La aplicación está configurada para el repositorio `Comment-Jordan/ocean`, con
la ruta base `/ocean/` de Vite. Para publicar:

1. En GitHub, abre **Settings → Pages** y elige **Deploy from a branch** como
   origen. Selecciona la rama `gh-pages` y la carpeta `/(root)`.
2. Desde la raíz del proyecto, ejecuta:

   ```sh
   npm run deploy
   ```

El comando compila la aplicación y publica el contenido de `dist` en la rama
`gh-pages`. Cuando termine, estará disponible en
https://comment-jordan.github.io/ocean/. Si la aplicación usa Supabase,
configura las variables `VITE_SUPABASE_URL` y
`VITE_SUPABASE_PUBLISHABLE_KEY` en `.env.local` antes de compilar; no subas ese
archivo al repositorio.

## Conectar con Supabase

El cliente de Supabase está disponible en `src/lib/supabase.ts`. Configura
`VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env.local`; puedes
copiarlas desde la sección **Connect** de tu proyecto en Supabase. También se
acepta `VITE_SUPABASE_ANON_KEY` por compatibilidad. Nunca pongas la clave
`service_role` en una aplicación de navegador.

La aplicación inicia en una pantalla de login y solo muestra su contenido cuando
Supabase Auth confirma una sesión. Inicia sesión con un usuario existente en
**Authentication → Users** de Supabase. El SDK conserva y restaura la sesión al
recargar la página.

Después de iniciar sesión, el menú lateral permite acceder al inicio y a la
solicitud, donde se pueden agregar o quitar detalles de factura. Los datos
maestros se generan al guardar: el usuario autenticado y la fecha UTC. El menú
está separado en `src/layouts/Sidebar.tsx`, con sus estilos en
`src/layouts/Sidebar.css`.

El menú **Solicitudes** muestra las solicitudes visibles para el usuario según
las políticas RLS; cada una tiene una vista de detalles de solo lectura. Al crear
una solicitud, se actualiza la lista.

Para recibir avisos de nuevas solicitudes en cualquier pantalla, ejecuta una
sola vez `supabase/migrations/20261216193000_notificaciones_solicitudes.sql`
en el SQL Editor. Usa Supabase Realtime Broadcast en un canal privado: todos los
usuarios autenticados reciben un aviso genérico cuando se crea una solicitud,
sin recibir el registro ni sus datos. La lista se actualiza conservando la página
actual y sigue respetando RLS, por lo que una solicitud anunciada puede no ser
visible para ese usuario.

El aviso solo llega mientras la aplicación está conectada; no es una bandeja
persistente. Tras una reconexión se actualiza la lista, pero no se recuperan
notificaciones perdidas. Si falla la conexión, aparece una opción para reconectar.
Revisa las políticas existentes de `realtime.messages`: las políticas permisivas
se combinan y una política de inserción amplia podría permitir avisos falsos.
La creación de solicitudes y el envío del aviso forman parte de la misma
transacción: si el trigger lanza un error, se revierte la creación. En algunas
fallas Supabase `realtime.send` registra una advertencia y descarta el aviso sin
abortar la transacción; revisa los logs de Postgres y Realtime si no llegan avisos.

Para mostrar solicitante, departamento y estatus en la lista, ejecuta una sola vez
`supabase/migrations/20261216190000_request_list_metadata.sql` en el SQL Editor.
Requiere RLS activo en `solicitud_pago`, `usuario_departamento`, `departamento`
y `estatus_solicitud`. El script sincroniza el correo de Auth en una tabla
protegida; solo se muestran correos de creadores de solicitudes visibles según
RLS. Si el usuario tiene varios departamentos se utiliza el vínculo con mayor
`usuario_departamento.id`. Si falta un correo, departamento o nombre de
estatus, la lista lo indica como no disponible.

La migración concede lectura limitada a las columnas necesarias y añade políticas
de lectura para los datos relacionados con solicitudes visibles. Revisa las
políticas existentes: las políticas permisivas se combinan con OR y pueden
conceder acceso adicional. El script debe ejecutarse con permisos para crear un
trigger en `auth.users`; los correos quedan sincronizados al crear usuarios o
actualizar su correo.

### Dashboard de inicio

Ejecuta una sola vez `supabase/migrations/20261216191000_dashboard_solicitudes.sql`
con un rol que pueda leer todas las filas de `solicitud_pago`, `detalle_solicitud`,
`usuario_departamento` y `departamento`, sin restricciones RLS. El dashboard
muestra el histórico completo, cuenta como autorizadas las solicitudes con
estatus `2` y suma sus detalles separando MXN (`cambio_moneda = 1`) y USD
(`cambio_moneda = 2`), sin convertir ni mezclar monedas.

Todos los usuarios autenticados pueden consultar estos indicadores globales,
incluso si RLS les impide consultar algunas solicitudes individuales. La función
solo devuelve agregados; no modifica los permisos de lectura de solicitudes ni
sus detalles. Revisa esta autorización antes de aplicar la migración.

El departamento es el vínculo actual de mayor ID del solicitante, no un dato
histórico: cambiarlo afecta también los indicadores de solicitudes anteriores.
Las solicitudes sin vínculo se agrupan como «Sin departamento». La fecha mensual
usa la fecha de creación almacenada en UTC. Se advierte si hay solicitudes
autorizadas sin detalles, importes inválidos o monedas distintas de 1 y 2.

Los selectores del formulario consultan las tablas `proveedor`, `concepto_solicitud`,
`banco` y `cambio_moneda`, usando las columnas `id` y `nombre`. Los usuarios autenticados
necesitan permisos de lectura y políticas RLS adecuadas para estas tablas.

### Guardar solicitudes

Ejecuta, en orden, `supabase/migrations/20261216165730_create_solicitud_pago_rpc.sql`
y `supabase/migrations/20261216172731_fix_cambio_moneda_bigint.sql` en el SQL
Editor de Supabase antes de usar **Guardar**. La segunda migración requiere que
`cambio_moneda.id` y `detalle_solicitud.cambio_moneda` sean de tipo `bigint`. La
función inserta la solicitud y sus detalles en una sola transacción,
seleccionando para cada banco la cuenta activa con mayor `id`. Si no hay una
cuenta activa accesible o falla una inserción, se revierte toda la solicitud.

Ejecuta también `supabase/migrations/20261216175043_default_solicitud_estatus.sql`
para que las solicitudes nuevas reciban por defecto el estatus `1` (por
autorizar). El cambio no modifica las solicitudes existentes; si hay una clave
foránea de estatus, el registro `1` debe existir.

La función usa los permisos del usuario autenticado. Configura los privilegios
de `INSERT` y las políticas RLS correspondientes para `solicitud_pago` y
`detalle_solicitud`, y los privilegios de `SELECT` y políticas RLS para
`solicitud_pago` (necesarios para devolver el ID), `cuenta_bancaria` y
`cambio_moneda`. Las políticas de inserción deben impedir que un usuario cree
solicitudes o detalles en nombre de otros usuarios. No desactives RLS para
resolver errores de permisos.

Para consultar los detalles, `authenticated` también necesita permisos `SELECT`
y políticas RLS que permitan leer los detalles de sus solicitudes y los nombres
relacionados de `proveedor`, `concepto_solicitud`, `cuenta_bancaria`, `banco` y
`cambio_moneda`. La lista nunca elude RLS y no expone solicitudes que la política
del usuario no permita consultar.

Si aún no hay una política de lectura de detalles, ejecuta una vez
`supabase/migrations/20261216173831_read_own_request_details.sql` en Supabase.
Requiere que `solicitud_pago`, `detalle_solicitud` y `cuenta_bancaria` tengan
RLS activo. Permite leer los detalles y el banco de cuentas relacionadas con
solicitudes propias, incluso si una cuenta deja de estar activa. Revisa también
las políticas existentes: las políticas permisivas de PostgreSQL se combinan y
pueden conceder acceso adicional.

### Documentos de solicitud

Antes de ejecutar `supabase/migrations/20261216180000_documento_solicitud.sql`:

1. En **Storage**, configura el bucket existente `solicitudes` como **privado**.
   Esto afecta los enlaces públicos existentes de todo el bucket.
2. Limita el bucket a 20 MB (20.971.520 bytes) y a los tipos MIME
   `application/pdf`, `image/jpeg` e `image/png`. El límite global de Storage
   debe permitir al menos ese tamaño.
3. Revisa las políticas existentes de `storage.objects` y `solicitud_pago`: las
   políticas permisivas se combinan y otras políticas podrían conceder acceso
   adicional. El script agrega políticas limitadas al propietario; no elimina
   las existentes.

Puedes comprobar la configuración desde el SQL Editor:

```sql
select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'solicitudes';
```

Luego ejecuta la migración en el SQL Editor. Crea `solicitud_documento` con una
fila por solicitud y registra el archivo y el cambio de estatus `1` a `2` en
una misma transacción de base de datos. Solo el propietario puede subirlo y no
se permite reemplazarlo. El archivo puede descargarse desde el detalle de la
solicitud.

La subida a Storage y la transacción de base de datos son operaciones separadas.
Si se interrumpe la conexión, usa **Reintentar** sin salir de la pantalla. Si
se abandona la pantalla antes de completar el registro, podría quedar un archivo
privado sin asociar; un administrador debe comprobarlo y limpiarlo desde Storage
si corresponde. Las restricciones comprueban extensión, MIME y tamaño, pero no
analizan el contenido del archivo.
La aplicación necesita HTTPS o localhost para generar rutas únicas de archivo.

Para consultar una tabla desde un componente:

```ts
import { supabase } from './lib/supabase'

const { data, error } = await supabase.from('tu_tabla').select('*')
if (error) throw error
```

Reemplaza `tu_tabla` por una tabla existente y revisa sus políticas de Row Level
Security (RLS) para permitir solo el acceso que tu aplicación necesita.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```
