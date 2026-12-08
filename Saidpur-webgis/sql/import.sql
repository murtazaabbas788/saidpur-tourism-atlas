
-- ==========================================
-- SAIDPUR TOURISM ATLAS
-- Web GIS Application Assignment No. 3
-- CSV Import and Spatial Data Preparation
-- ==========================================


-- STEP 1: CSV IMPORT
--
-- CSV File: saidpur_facilities.csv
--
-- Import Method: pgAdmin 4 Import/Export Data
-- Target Table: public.saidpur_facilities
-- Format: CSV
-- Encoding: UTF8
-- Header: Yes
-- Delimiter: Comma
-- Quote: Double Quote
-- Escape: Double Quote
--
-- Total imported records: 21
-- Total imported attribute columns: 9
--
-- Execute the CSV import through pgAdmin
-- before running the following SQL commands.


-- STEP 2: Verify imported records

SELECT *
FROM public.saidpur_facilities
ORDER BY facility_id;


-- STEP 3: Generate PostGIS point geometries

ALTER TABLE public.saidpur_facilities

ADD COLUMN geom GEOMETRY(Point, 4326)

GENERATED ALWAYS AS (

    ST_SetSRID(

        ST_MakePoint(longitude, latitude),

        4326

    )

) STORED;


-- STEP 4: Create spatial index

CREATE INDEX facilities_geom_idx

ON public.saidpur_facilities

USING GIST (geom);


-- STEP 5: Synchronize identity sequence

SELECT setval(

    pg_get_serial_sequence(

        'public.saidpur_facilities',

        'facility_id'

    ),

    (SELECT MAX(facility_id)

     FROM public.saidpur_facilities)

);


-- STEP 6: Validate spatial geometries

SELECT

    COUNT(*) AS total_facilities,

    COUNT(*) FILTER (

        WHERE ST_IsValid(geom)

    ) AS valid_geometries,

    COUNT(*) FILTER (

        WHERE NOT ST_IsValid(geom)

    ) AS invalid_geometries

FROM public.saidpur_facilities;


-- STEP 7: Verify coordinate reference system

SELECT DISTINCT

    ST_SRID(geom) AS srid,

    ST_GeometryType(geom) AS geometry_type

FROM public.saidpur_facilities;


-- STEP 8: Calculate category statistics

SELECT

    main_category,

    COUNT(*) AS total

FROM public.saidpur_facilities

GROUP BY main_category

ORDER BY main_category;


-- STEP 9: Test GeoJSON generation

SELECT

    facility_id,

    name,

    main_category,

    ST_AsGeoJSON(geom) AS geojson

FROM public.saidpur_facilities

ORDER BY facility_id;
