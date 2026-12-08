
"use strict";

/* =========================================
   1. IMPORT DEPENDENCIES
========================================= */

const path = require("path");
const crypto = require("crypto");
const express = require("express");
const { Pool } = require("pg");

require("dotenv").config({
    path: path.join(__dirname, "../.env")
});


/* =========================================
   2. EXPRESS CONFIGURATION
========================================= */

const app = express();

const PORT = Number(process.env.PORT || 3000);

app.disable("x-powered-by");

app.use(express.json({
    limit: "32kb"
}));

app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});


/* =========================================
   3. POSTGRESQL CONNECTION
========================================= */

const pool = new Pool({

    host: process.env.DB_HOST || "localhost",

    port: Number(process.env.DB_PORT || 5432),

    database: process.env.DB_NAME || "saidpur_tourism_gis",

    user: process.env.DB_USER || "postgres",

    password: process.env.DB_PASSWORD,

    max: 5,

    idleTimeoutMillis: 30000,

    connectionTimeoutMillis: 5000

});

pool.on("error", error => {

    console.error(
        "PostgreSQL connection error:",
        error.message
    );

});


/* =========================================
   4. FACILITY CATEGORIES
========================================= */

const validCategories = [

    "Restaurant",
    "Tourism",
    "Visitor Service"

];


/* =========================================
   5. FACILITY SELECT QUERY
========================================= */

const FACILITY_SELECT = `

    SELECT
        facility_id,
        name,
        main_category,
        subcategory,
        latitude,
        longitude,
        address,
        phone,
        source,

        ST_AsGeoJSON(geom, 15)::json AS geometry

    FROM public.saidpur_facilities

`;


/* =========================================
   6. GEOJSON CONVERSION
========================================= */

function createFeatureCollection(rows) {

    return {

        type: "FeatureCollection",

        features: rows.map(row => {

            const { geometry, ...properties } = row;

            return {

                type: "Feature",

                id: properties.facility_id,

                geometry,

                properties

            };

        })

    };

}


/* =========================================
   7. DATABASE HEALTH CHECK
========================================= */

app.get("/api/health", async (req, res) => {

    try {

        const result = await pool.query(`

            SELECT
                current_database() AS database,
                PostGIS_Version() AS postgis_version

        `);

        res.json({

            status: "success",

            server: "Running",

            database: "Connected",

            database_name: result.rows[0].database,

            postgis_version: result.rows[0].postgis_version

        });

    } catch (error) {

        console.error(error.message);

        res.status(503).json({

            status: "error",

            error: "Database unavailable"

        });

    }

});


/* =========================================
   8. GET ALL FACILITIES
========================================= */

app.get("/api/facilities", async (req, res, next) => {

    try {

        const {
            category,
            subcategory,
            search
        } = req.query;

        const filters = [];
        const values = [];


        // Validate query parameters

        for (const value of [
            category,
            subcategory,
            search
        ]) {

            if (

                value !== undefined &&

                (
                    typeof value !== "string" ||
                    value.length > 200
                )

            ) {

                return res.status(400).json({

                    error: "Invalid filter parameter"

                });

            }

        }


        // Filter by main category

        if (category?.trim()) {

            const normalized =
                category.trim().toLowerCase();

            const valid = validCategories.some(value =>

                value.toLowerCase() === normalized

            );

            if (!valid) {

                return res.status(400).json({

                    error: "Invalid facility category"

                });

            }

            values.push(normalized);

            filters.push(

                `LOWER(main_category) = $${values.length}`

            );

        }


        // Filter by subcategory

        if (subcategory?.trim()) {

            values.push(subcategory.trim());

            filters.push(

                `LOWER(subcategory) = LOWER($${values.length})`

            );

        }


        // Search by facility name

        if (search?.trim()) {

            values.push(search.trim());

            filters.push(

                `STRPOS(LOWER(name), LOWER($${values.length})) > 0`

            );

        }


        // Build query

        let query = FACILITY_SELECT;

        if (filters.length) {

            query += ` WHERE ${filters.join(" AND ")}`;

        }

        query += " ORDER BY name, facility_id";

        const result = await pool.query(query, values);

        res.type("application/geo+json");

        res.json(
            createFeatureCollection(result.rows)
        );

    } catch (error) {

        next(error);

    }

});


/* =========================================
   9. VALIDATE FACILITY ID
========================================= */

function validId(value) {

    return (

        /^\d+$/.test(value) &&

        Number.isSafeInteger(Number(value)) &&

        Number(value) > 0 &&

        Number(value) <= 2147483647

    );

}


/* =========================================
   10. GET INDIVIDUAL FACILITY
========================================= */

app.get("/api/facilities/:id", async (req, res, next) => {

    try {

        if (!validId(req.params.id)) {

            return res.status(400).json({

                error: "Invalid facility ID"

            });

        }

        const result = await pool.query(

            `${FACILITY_SELECT} WHERE facility_id = $1`,

            [Number(req.params.id)]

        );

        if (!result.rows.length) {

            return res.status(404).json({

                error: "Facility not found"

            });

        }

        res.type("application/geo+json");

        res.json(
            createFeatureCollection(result.rows)
        );

    } catch (error) {

        next(error);

    }

});


/* =========================================
   11. STATISTICS API
========================================= */

app.get("/api/statistics", async (req, res, next) => {

    try {

        const result = await pool.query(`

            SELECT
                main_category,
                subcategory,
                COUNT(*)::integer AS total

            FROM public.saidpur_facilities

            GROUP BY
                main_category,
                subcategory

            ORDER BY
                main_category,
                subcategory

        `);

        const categories = {

            Restaurant: 0,
            Tourism: 0,
            "Visitor Service": 0

        };

        let total = 0;

        result.rows.forEach(row => {

            categories[row.main_category] =

                (categories[row.main_category] || 0) +
                row.total;

            total += row.total;

        });

        res.json({

            total_facilities: total,

            restaurants: categories.Restaurant,

            tourism: categories.Tourism,

            visitor_services: categories["Visitor Service"],

            categories,

            subcategories: result.rows

        });

    } catch (error) {

        next(error);

    }

});


/* =========================================
   12. ADMIN AUTHENTICATION
========================================= */

function requireAdmin(req, res, next) {

    const expected = process.env.ADMIN_TOKEN || "";

    if (expected.length < 24) {

        return res.status(503).json({

            error:
                "Admin editing is disabled. " +
                "Configure an ADMIN_TOKEN of at least 24 characters."

        });

    }

    const supplied = req.get("x-token") || "";

    const hash = value =>

        crypto.createHash("sha256")
            .update(value)
            .digest();

    const authorized = crypto.timingSafeEqual(

        hash(expected),

        hash(supplied)

    );

    if (!authorized) {

        return res.status(401).json({

            error: "Invalid admin token"

        });

    }

    next();

}


/* =========================================
   13. ADMIN LOGIN
========================================= */

app.post(
    "/api/admin/login",
    requireAdmin,
    (req, res) => {

        res.json({

            success: true,

            role: "admin"

        });

    }
);


/* =========================================
   14. VALIDATE FACILITY ATTRIBUTES
========================================= */

function parseFacility(body) {

    if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
    ) {

        return null;

    }

    const textFields = {

        name: 200,

        main_category: 50,

        subcategory: 100,

        address: 1000,

        phone: 50,

        source: 1000

    };

    const data = {};

    for (const [key, maxLength] of
        Object.entries(textFields)) {

        const value = body[key];

        if (

            value !== undefined &&

            value !== null &&

            (
                typeof value !== "string" ||
                value.length > maxLength
            )

        ) {

            return null;

        }

        data[key] = typeof value === "string"

            ? value.trim() || null

            : null;

    }


    // Validate mandatory attributes

    if (

        !data.name ||

        !validCategories.includes(data.main_category)

    ) {

        return null;

    }


    // Validate geographic coordinates

    const { latitude, longitude } = body;

    if (

        typeof latitude !== "number" ||

        typeof longitude !== "number" ||

        !Number.isFinite(latitude) ||

        !Number.isFinite(longitude) ||

        latitude < -90 ||

        latitude > 90 ||

        longitude < -180 ||

        longitude > 180

    ) {

        return null;

    }

    data.latitude = latitude;

    data.longitude = longitude;

    return data;

}


/* =========================================
   15. ADD NEW FACILITY
========================================= */

app.post(
    "/api/facilities",
    requireAdmin,
    async (req, res, next) => {

        try {

            const data = parseFacility(req.body);

            if (!data) {

                return res.status(400).json({

                    error: "Invalid facility data or coordinates"

                });

            }

            const query = `

                INSERT INTO public.saidpur_facilities (

                    name,
                    main_category,
                    subcategory,
                    latitude,
                    longitude,
                    address,
                    phone,
                    source

                )

                VALUES (

                    $1, $2, $3, $4,
                    $5, $6, $7, $8

                )

                RETURNING facility_id

            `;

            const values = [

                data.name,
                data.main_category,
                data.subcategory,
                data.latitude,
                data.longitude,
                data.address,
                data.phone,
                data.source

            ];

            const result = await pool.query(query, values);

            res.status(201).json({

                success: true,

                facility_id: result.rows[0].facility_id,

                message: "Facility created successfully"

            });

        } catch (error) {

            next(error);

        }

    }
);


/* =========================================
   16. UPDATE EXISTING FACILITY
========================================= */

app.put(
    "/api/facilities/:id",
    requireAdmin,
    async (req, res, next) => {

        try {

            if (!validId(req.params.id)) {

                return res.status(400).json({

                    error: "Invalid facility ID"

                });

            }

            const data = parseFacility(req.body);

            if (!data) {

                return res.status(400).json({

                    error: "Invalid facility data or coordinates"

                });

            }

            const query = `

                UPDATE public.saidpur_facilities

                SET
                    name = $1,
                    main_category = $2,
                    subcategory = $3,
                    latitude = $4,
                    longitude = $5,
                    address = $6,
                    phone = $7,
                    source = $8

                WHERE facility_id = $9

                RETURNING facility_id

            `;

            const values = [

                data.name,
                data.main_category,
                data.subcategory,
                data.latitude,
                data.longitude,
                data.address,
                data.phone,
                data.source,
                Number(req.params.id)

            ];

            const result = await pool.query(query, values);

            if (!result.rows.length) {

                return res.status(404).json({

                    error: "Facility not found"

                });

            }

            res.json({

                success: true,

                facility_id: result.rows[0].facility_id,

                message: "Facility updated successfully"

            });

        } catch (error) {

            next(error);

        }

    }
);


/* =========================================
   17. DELETE FACILITY
========================================= */

app.delete(
    "/api/facilities/:id",
    requireAdmin,
    async (req, res, next) => {

        try {

            if (!validId(req.params.id)) {

                return res.status(400).json({

                    error: "Invalid facility ID"

                });

            }

            const result = await pool.query(

                `

                    DELETE FROM public.saidpur_facilities

                    WHERE facility_id = $1

                `,

                [Number(req.params.id)]

            );

            if (!result.rowCount) {

                return res.status(404).json({

                    error: "Facility not found"

                });

            }

            res.json({

                success: true,

                message: "Facility deleted successfully"

            });

        } catch (error) {

            next(error);

        }

    }
);


/* =========================================
   18. UNDEFINED API ROUTES
========================================= */

app.use("/api", (req, res) => {

    res.status(404).json({

        error: "API endpoint not found"

    });

});


/* =========================================
   19. SERVE FRONTEND
========================================= */

app.use(

    express.static(

        path.join(__dirname, "../public")

    )

);

app.use((req, res) => {

    res.status(404).send("Page not found");

});


/* =========================================
   20. ERROR HANDLING
========================================= */

app.use((error, req, res, next) => {

    console.error("Server error:", error.message);

    if (res.headersSent) {

        return next(error);

    }

    if (error.code === "23505") {

        return res.status(409).json({

            error: "A conflicting database record already exists"

        });

    }

    if (
        error.code === "23514" ||
        error.code === "23502" ||
        error.code === "22001" ||
        error.code === "22003"
    ) {

        return res.status(400).json({

            error: "Facility data violates database constraints"

        });

    }

    if (error.status === 400) {

        return res.status(400).json({

            error: "Invalid JSON request"

        });

    }

    if (error.status === 413) {

        return res.status(413).json({

            error: "Request is too large"

        });

    }

    res.status(500).json({

        error: "Internal server error"

    });

});


/* =========================================
   21. START LOCAL SERVER
========================================= */

async function startServer() {

    try {

        const result = await pool.query(`

            SELECT COUNT(*)::integer AS total

            FROM public.saidpur_facilities

        `);

        console.log("----------------------------------------");

        console.log("PostgreSQL connected successfully.");

        console.log(`Total facilities: ${result.rows[0].total}`);

        const server = app.listen(

            PORT,

            "127.0.0.1",

            () => {

                console.log("Saidpur Tourism Atlas is running.");

                console.log(`Website: http://localhost:${PORT}`);

                console.log("----------------------------------------");

            }

        );

        server.on("error", async error => {

            console.error("Server error:", error.message);

            await pool.end();

            process.exitCode = 1;

        });

        process.on("SIGINT", () => {

            server.close(async () => {

                await pool.end();

                process.exit(0);

            });

        });

    } catch (error) {

        console.error(

            "Database connection failed:",

            error.message

        );

        await pool.end();

        process.exitCode = 1;

    }

}

startServer();
