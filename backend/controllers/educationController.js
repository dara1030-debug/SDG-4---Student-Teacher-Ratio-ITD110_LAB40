const { client } = require('../config/db');

const TABLE_NAME = 'student_teacher_ratio_by_region';

const parseCsvLine = (line) => {
    const values = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        const next = line[i + 1];

        if (char === '"' && next === '"') {
            current += '"';
            i++;
        } else if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            values.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }

    values.push(current.trim());
    return values;
};

const normalizeHeader = (header) => header.toLowerCase().replace(/[^a-z0-9]/g, '');

// Parse the Region, Year, Ratio CSV and bulk-insert into Cassandra.
const importDataset = async (req, res) => {
    try {
        const { csv } = req.body;
        if (!csv) {
            return res.status(400).json({ message: 'CSV data is required' });
        }

        const lines = csv.split(/\r?\n/).filter((l) => l.trim());
        if (lines.length < 2) {
            return res.status(400).json({ message: 'CSV must have a header row and at least one data row' });
        }

        let headerIndex = lines.findIndex((line) => {
            const cols = parseCsvLine(line).map(normalizeHeader);
            return cols.includes('region') && cols.includes('year');
        });

        if (headerIndex === -1) {
            return res.status(400).json({ message: 'CSV headers must include Region, Year, and Ratio/Value' });
        }

        const headers = parseCsvLine(lines[headerIndex]).map(normalizeHeader);
        const regionIndex = headers.indexOf('region');
        const yearIndex = headers.indexOf('year');
        const valueIndex = headers.findIndex((h) => h === 'ratio' || h === 'value');

        if (valueIndex === -1) {
            return res.status(400).json({ message: 'CSV headers must include Ratio or Value' });
        }

        let inserted = 0;
        const queries = [];

        for (let i = headerIndex + 1; i < lines.length; i++) {
            const cols = parseCsvLine(lines[i]);
            const region = cols[regionIndex]?.trim();
            const year = parseInt(cols[yearIndex], 10);
            const value = parseFloat(cols[valueIndex]);

            if (!region || Number.isNaN(year) || Number.isNaN(value)) continue;

            queries.push({
                query: `INSERT INTO ${TABLE_NAME} (region, year, value) VALUES (?, ?, ?)`,
                params: [region, year, value],
            });
            inserted++;
        }

        // Execute in batches of 30 (Cassandra batch size limit)
        const BATCH_SIZE = 30;
        for (let i = 0; i < queries.length; i += BATCH_SIZE) {
            const batch = queries.slice(i, i + BATCH_SIZE);
            await client.batch(batch, { prepare: true });
        }

        res.json({ message: `Imported ${inserted} data points` });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Remove all imported rows while keeping the table ready for another CSV import.
const clearDataset = async (req, res) => {
    try {
        await client.execute(`TRUNCATE ${TABLE_NAME}`);
        res.json({ message: 'All imported records were removed' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Get all regions (distinct partition keys)
const getRegions = async (req, res) => {
    try {
        const result = await client.execute(`SELECT DISTINCT region FROM ${TABLE_NAME}`);
        const regions = result.rows.map((r) => r.region).sort();
        res.json(regions);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Get all data points for a region (newest year first)
const getByRegion = async (req, res) => {
    try {
        const region = req.params.region.trim();
        const result = await client.execute(
            `SELECT * FROM ${TABLE_NAME} WHERE region = ?`,
            [region],
            { prepare: true }
        );
        const data = result.rows.map((r) => ({
            region: r.region,
            year: r.year,
            value: r.value,
        }));
        res.json(data);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Get a single data point
const getOne = async (req, res) => {
    try {
        const { region, year } = req.params;
        const result = await client.execute(
            `SELECT * FROM ${TABLE_NAME} WHERE region = ? AND year = ?`,
            [region.trim(), parseInt(year)],
            { prepare: true }
        );
        if (result.rowLength === 0) {
            return res.status(404).json({ message: 'Data point not found' });
        }
        const r = result.rows[0];
        res.json({ region: r.region, year: r.year, value: r.value });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Create a new data point
const createOne = async (req, res) => {
    try {
        const { region, year, value } = req.body;
        if (!region || year == null || value == null) {
            return res.status(400).json({ message: 'Region, year, and value are required' });
        }

        await client.execute(
            `INSERT INTO ${TABLE_NAME} (region, year, value) VALUES (?, ?, ?)`,
            [region.trim(), parseInt(year), parseFloat(value)],
            { prepare: true }
        );

        res.status(201).json({ region: region.trim(), year: parseInt(year), value: parseFloat(value) });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// Update an existing data point
const updateOne = async (req, res) => {
    try {
        const { region, year } = req.params;
        const { value } = req.body;

        if (value == null) {
            return res.status(400).json({ message: 'Value is required' });
        }

        const existing = await client.execute(
            `SELECT * FROM ${TABLE_NAME} WHERE region = ? AND year = ?`,
            [region.trim(), parseInt(year)],
            { prepare: true }
        );
        if (existing.rowLength === 0) {
            return res.status(404).json({ message: 'Data point not found' });
        }

        await client.execute(
            `UPDATE ${TABLE_NAME} SET value = ? WHERE region = ? AND year = ?`,
            [parseFloat(value), region.trim(), parseInt(year)],
            { prepare: true }
        );

        res.json({ region: region.trim(), year: parseInt(year), value: parseFloat(value) });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// Delete a data point
const deleteOne = async (req, res) => {
    try {
        const { region, year } = req.params;

        const existing = await client.execute(
            `SELECT * FROM ${TABLE_NAME} WHERE region = ? AND year = ?`,
            [region.trim(), parseInt(year)],
            { prepare: true }
        );
        if (existing.rowLength === 0) {
            return res.status(404).json({ message: 'Data point not found' });
        }

        await client.execute(
            `DELETE FROM ${TABLE_NAME} WHERE region = ? AND year = ?`,
            [region.trim(), parseInt(year)],
            { prepare: true }
        );

        res.json({ message: 'Deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { importDataset, clearDataset, getRegions, getByRegion, getOne, createOne, updateOne, deleteOne };
