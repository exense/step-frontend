# Step Frontend (Step FE)

Step FE is part of Step and requires Step BE (https://github.com/exense/step) in order to be used.

Learn more about Step in our official documentation on https://step.dev/knowledgebase or download the full Step distribution at [step-distribution/releases](https://github.com/exense/step-distribution/releases)

For support, our enterprise version or our no-maintenance-required SaaS solution check out our website: http://step.dev

## Install dependencies

Run `npm install` to install all necessary dependencies.

## Development server

Run `npm run start:local` to build and serve step FE & step FE CORE. Navigate to `http://localhost:4200/`. The app will automatically reload if you change any of the source files.

## Connecting to Step BE

Start step BE on your local machine, with the start:local configuration the FE will map BE requests to port 8080

## Studio development server

Run `npm run start:ide:local` to serve the Studio frontend on `http://localhost:4202/`. It sends the backend requests to
the Studio backend on port 8083.

A Studio started without a bundled UI uses these development ports. A central Step instance uses other ports
(backend 8080, grid 8081, frontend 4201), so both can run at the same time. A Studio with a bundled UI reuses the port
of its last start, then 8080, then a free port, whichever is free first.

## Build Step

Invoke the command `npm run build` it will assemble the core library and step FE

## Generate OpenAPI classes with a local backend

`node generate-openapi-client.js http://localhost:8080/rest/private-openapi.json`

For the local Studio and filesystem APIs, run `npm run openapi:generate:studio -- http://localhost:8083/rest/private-openapi.json`
against a running Studio backend. A controller backend does not expose these endpoints. Both commands also accept a saved
OpenAPI JSON file. Studio generation updates `ide-generated` and reuses shared models and HTTP infrastructure from `generated`.
