# Explore Saidpur – Tourism Atlas

[![Leaflet](https://img.shields.io/badge/Leaflet-Web%20GIS-199900)](https://leafletjs.com/) [![PostgreSQL](https://img.shields.io/badge/PostgreSQL-PostGIS-336791)](https://postgis.net/) [![Node.js](https://img.shields.io/badge/Node.js-Express-339933)](https://nodejs.org/)

## Project Overview

Explore Saidpur is a dynamic Web GIS application developed for Assignment No. 3, **Development of a Dynamic Web GIS for Mapping Facilities and Services in Islamabad**. It maps restaurants, tourism facilities and visitor services in Saidpur Village and its surrounding area using an interactive Leaflet map connected to a PostgreSQL/PostGIS database.

**Developer:** [Murtaza Bin Abbas]
**Project type:** Academic Web GIS | Assignment No. 3  
**Status:** Local application (requires a PostgreSQL/PostGIS database)

## Dataset

The dataset contains 21 geographic point features in WGS 84 (EPSG:4326).

| Category | Facilities |
| --- | ---: |
| Restaurant | 6 |
| Tourism | 13 |
| Visitor Service | 2 |
| Total | 21 |

OpenStreetMap and Overpass Turbo were used for initial spatial data acquisition, Google Maps was consulted for supplementary facility information, and QGIS was used for spatial data preparation. For local setup, place the final UTF-8 CSV at `dataset/processed/saidpur_facilities.csv`. The academic submission includes the dataset; public redistribution is subject to the source providers’ terms.

The CSV contains nine fields: `facility_id`, `name`, `main_category`, `subcategory`, `latitude`, `longitude`, `address`, `phone` and `source`. PostGIS generates a tenth column, `geom`, from the coordinates.

## Technologies Used

- Frontend: HTML, CSS, JavaScript, Leaflet and Leaflet MarkerCluster
- Backend: Node.js, Express.js, pg and dotenv
- Database: PostgreSQL and PostGIS
- Development tools: Visual Studio Code, pgAdmin 4 and QGIS
- Basemaps: OpenStreetMap, Esri World Imagery and Dark Street (styled OpenStreetMap)

## Features

- Interactive map with pan, zoom and categorized facility markers
- Dynamic facility statistics and marker clustering
- Facility search with suggestions and automatic map navigation
- Category and subcategory filters and facility visibility controls
- Street, satellite and dark basemap switching
- Places list, data source information and map legend
- Interactive popups with facility attributes, coordinate copying, directions and zoom controls
- Browser geolocation and Fit Map controls
- CSV and GeoJSON export of displayed facilities
- Token-protected administration panel for creating, reading, updating and deleting facility records
- REST API for dynamic retrieval of spatial and attribute data

## Project Structure

```text
Saidpur-WebGIS/
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── server/
│   └── server.js
├── sql/
│   ├── schema.sql
│   └── import.sql
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

## Installation and Setup

### 1. Prerequisites

Install Node.js and npm, PostgreSQL with the compatible PostGIS extension, and pgAdmin 4. An internet connection is required for external map tiles and frontend libraries.

### 2. Download the Project and Install Dependencies

Clone this repository using its **Code → HTTPS** URL, or download the ZIP using **Code → Download ZIP**. Open the extracted or cloned project folder in a terminal.

```bash
npm ci
```

If a lockfile is not available, use `npm install` instead.

### 3. Create the Database

In pgAdmin 4, create a database named `saidpur_tourism_gis`. Open its Query Tool and execute the contents of `sql/schema.sql` to enable PostGIS and create the `public.saidpur_facilities` table.

### 4. Import the CSV Dataset

Right-click `public.saidpur_facilities` in pgAdmin and select **Import/Export Data**. Configure the import as follows:

| Setting | Value |
| --- | --- |
| Operation | Import |
| Filename | `dataset/processed/saidpur_facilities.csv` (select the actual local file) |
| Format | CSV |
| Encoding | UTF8 |
| Header | Yes |
| Delimiter | Comma (`,`) |
| Quote | Double quote (`"`) |
| Escape | Double quote (`"`) |

Keep all nine CSV columns selected in their original order and complete the import.

Execute `sql/import.sql` in the same database to generate point geometries, create the GiST spatial index, synchronize the identity sequence and validate the dataset. Expected initial results: 21 records, 21 valid point geometries and zero invalid geometries.

Run the schema, CSV import and geometry creation steps only once on a fresh database. Do not repeat them on an already populated database.

### 5. Configure Environment Variables

Create a `.env` file in the project root using `.env.example` as a reference:

```env
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=saidpur_tourism_gis
DB_USER=postgres
DB_PASSWORD="YOUR_POSTGRES_PASSWORD"
ADMIN_TOKEN="YOUR_RANDOM_ADMIN_TOKEN"
```

Replace the password with your own PostgreSQL password. Generate a secure administration token with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the generated token into `ADMIN_TOKEN`. The token must be at least 24 characters long. Do not share or commit the actual `.env` file.

### 6. Run the Application

```bash
npm run check
npm start
```

Open http://localhost:3000 in a web browser. The application should display 21 mapped facilities on a fresh import of the supplied dataset.

To stop the server, press `Ctrl+C` in the terminal.

## REST API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Database connectivity check |
| GET | `/api/facilities` | Retrieve facility GeoJSON |
| GET | `/api/facilities/:id` | Retrieve one facility |
| GET | `/api/statistics` | Retrieve facility statistics |
| POST | `/api/admin/login` | Authenticate administrator |
| POST | `/api/facilities` | Create facility |
| PUT | `/api/facilities/:id` | Update facility |
| DELETE | `/api/facilities/:id` | Delete facility |

The facilities endpoint supports `category`, `subcategory` and `search` query parameters. Administration requests require the configured token in the `x-token` HTTP header.

## Data Sources and Limitations

- OpenStreetMap: https://www.openstreetmap.org/copyright
- Overpass Turbo: https://overpass-turbo.eu/
- Google Maps: https://maps.google.com/
- Esri World Imagery: https://goto.arcgisonline.com/maps/World_Imagery

The dataset is a selected academic dataset, not a complete or continuously verified register of Saidpur facilities. Missing attribute information may be blank. External basemaps and supplementary data remain subject to their respective providers' terms and attribution requirements. Review data permissions and strengthen authentication before any public deployment.

This project is configured for local academic demonstration. GitHub hosts the source code; it does not run the Node.js server or PostgreSQL database.

## Author

**Murtaza Bin Abbas** 

Developed as a practical academic project in Web GIS and spatial database development. No license is asserted over third-party data or imagery.
