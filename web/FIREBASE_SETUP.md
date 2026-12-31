# Configuración de Firebase (`networth-algam-dev`)

Esta aplicación usa **Firebase Authentication** y **Cloud Firestore** en tu proyecto **`networth-algam-dev`**.

---

## 1. Habilitar servicios en Firebase Console

1. Abre [Firebase Console — networth-algam-dev](https://console.firebase.google.com/project/networth-algam-dev/overview).
2. **Authentication** → *Comenzar* → habilita **Correo electrónico y contraseña**.
3. **Firestore Database** → *Crear base de datos* (modo producción) → en la pestaña **Reglas**, pega el contenido de [`web/firestore.rules`](./firestore.rules) y pulsa **Publicar**.

---

## 2. Obtener llaves del cliente Web (`NEXT_PUBLIC_FIREBASE_*`)

1. Ve a **Configuración del proyecto → General → Tus apps → App web (`</>`)**.
2. Copia `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId` y `appId`.
3. Pégalos en `web/.env.local` (y en las variables de entorno de tu plataforma de despliegue).

---

## 3. Configurar Firebase Admin SDK (Consola `/admin` + Carga Masiva CSV)

1. Ve a **Configuración del proyecto → Cuentas de servicio → SDK de Firebase Admin → Generar nueva clave privada**.
2. **En local**: guarda el archivo JSON descargado como `web/data/firebase-service-account.json` *(ignorado automáticamente por `.gitignore`)*.
3. **En producción (Vercel / App Hosting)**: agrega la variable de entorno **`FIREBASE_SERVICE_ACCOUNT_KEY`** con el contenido JSON (o en base64).

---

## 4. Subir tu histórico completo de gastos/ingresos (25,000+ filas)

```bash
cd web
npm run sync:transacciones -- data/data_completa.csv
```

> Las transacciones se guardan en **buckets mensuales** (`transacciones_meses/{YYYY-MM}`): 8.5 años de historial ocupan solo ~102 documentos (< 100 KB por mes), reduciendo 250× el costo de lecturas en Firestore.
