# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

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
una solicitud, se actualiza la lista. El selector de documentos es únicamente
visual: todavía no sube ni almacena archivos.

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
