const API_URL = 'http://localhost:3000/api/student-teacher-ratio';

const csvFileInput = document.getElementById('csv-file');
const fileName = document.getElementById('file-name');
const importBtn = document.getElementById('import-btn');
const clearBtn = document.getElementById('clear-btn');
const refreshBtn = document.getElementById('refresh-btn');
const exportBtn = document.getElementById('export-btn');
const importStatus = document.getElementById('import-status');
const dataForm = document.getElementById('data-form');
const formTitle = document.getElementById('form-title');
const submitBtn = document.getElementById('submit-btn');
const cancelBtn = document.getElementById('cancel-btn');
const regionInput = document.getElementById('region');
const yearInput = document.getElementById('year');
const valueInput = document.getElementById('value');
const editOriginalRegion = document.getElementById('edit-original-region');
const editOriginalYear = document.getElementById('edit-original-year');
const regionSelect = document.getElementById('region-select');
const regionOptions = document.getElementById('region-options');
const searchInput = document.getElementById('search-input');
const sortSelect = document.getElementById('sort-select');
const dataTbody = document.getElementById('data-tbody');
const noData = document.getElementById('no-data');
const tableStatus = document.getElementById('table-status');
const statRecords = document.getElementById('stat-records');
const statRegions = document.getElementById('stat-regions');
const statLatestYear = document.getElementById('stat-latest-year');
const statAverage = document.getElementById('stat-average');

let isEditing = false;
let allRows = [];
let regionsCache = [];

csvFileInput.addEventListener('change', () => {
    fileName.textContent = csvFileInput.files[0]?.name || 'Choose CSV file';
});

importBtn.addEventListener('click', async () => {
    const file = csvFileInput.files[0];
    if (!file) {
        showImportStatus('Please select a CSV file.', true);
        return;
    }

    const text = await file.text();
    setLoading(true, 'Importing...');

    try {
        const data = await fetchJson(`${API_URL}/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ csv: text }),
        });
        showImportStatus(data.message, false);
        await loadDashboard();
    } catch (err) {
        showImportStatus(err.message, true);
    } finally {
        setLoading(false);
    }
});

refreshBtn.addEventListener('click', loadDashboard);
clearBtn.addEventListener('click', clearRecords);
regionSelect.addEventListener('change', renderView);
searchInput.addEventListener('input', renderView);
sortSelect.addEventListener('change', renderView);
exportBtn.addEventListener('click', exportVisibleRows);
cancelBtn.addEventListener('click', resetForm);

function setLoading(isLoading, label = 'Import CSV') {
    importBtn.disabled = isLoading;
    clearBtn.disabled = isLoading;
    refreshBtn.disabled = isLoading;
    if (isLoading) exportBtn.disabled = true;
    importBtn.textContent = isLoading ? label : 'Import CSV';
}

function showImportStatus(msg, isError) {
    importStatus.textContent = msg;
    importStatus.className = isError ? 'status error' : 'status success';
    importStatus.classList.remove('hidden');
}

async function clearRecords() {
    if (allRows.length === 0) {
        showImportStatus('There are no records to clear.', true);
        return;
    }

    const confirmed = confirm('Remove all imported records? You can import the CSV again after this.');
    if (!confirmed) return;

    setLoading(true, 'Import CSV');
    clearBtn.textContent = 'Clearing...';

    try {
        const data = await fetchJson(`${API_URL}/records`, { method: 'DELETE' });
        csvFileInput.value = '';
        fileName.textContent = 'Choose CSV file';
        showImportStatus(data.message, false);
        await loadDashboard();
    } catch (err) {
        showImportStatus(err.message, true);
    } finally {
        clearBtn.textContent = 'Clear Records';
        setLoading(false);
        exportBtn.disabled = getVisibleRows().length === 0;
    }
}

async function loadDashboard() {
    tableStatus.textContent = 'Loading records...';
    setLoading(true, 'Import CSV');

    try {
        regionsCache = await fetchJson(`${API_URL}/regions`);
        allRows = [];

        for (const region of regionsCache) {
            const rows = await fetchJson(`${API_URL}/${encodeURIComponent(region)}`);
            allRows.push(...rows);
        }

        populateRegionControls(regionsCache);
        renderStats(allRows);
        renderView();
    } catch (err) {
        allRows = [];
        renderStats([]);
        renderView();
        tableStatus.textContent = `Could not load data: ${err.message}`;
    } finally {
        setLoading(false);
        exportBtn.disabled = getVisibleRows().length === 0;
    }
}

async function fetchJson(url, options) {
    const res = await fetch(url, options);
    const text = await res.text();
    const data = text ? parseJsonResponse(text, url) : {};
    if (!res.ok) throw new Error(data.message || 'Request failed');
    return data;
}

function parseJsonResponse(text, url) {
    try {
        return JSON.parse(text);
    } catch {
        throw new Error(`Backend route did not return JSON. Restart the backend, then try again. URL: ${url}`);
    }
}

function populateRegionControls(regions) {
    const selected = regionSelect.value;
    regionSelect.innerHTML = '<option value="">All Regions</option>';
    regionOptions.innerHTML = '';

    regions.forEach((region) => {
        const selectOption = document.createElement('option');
        selectOption.value = region;
        selectOption.textContent = region;
        regionSelect.appendChild(selectOption);

        const dataOption = document.createElement('option');
        dataOption.value = region;
        regionOptions.appendChild(dataOption);
    });

    if (regions.includes(selected)) {
        regionSelect.value = selected;
    }
}

function getVisibleRows() {
    const selectedRegion = regionSelect.value;
    const searchTerm = searchInput.value.trim().toLowerCase();

    return allRows
        .filter((row) => !selectedRegion || row.region === selectedRegion)
        .filter((row) => {
            if (!searchTerm) return true;
            return row.region.toLowerCase().includes(searchTerm) || String(row.year).includes(searchTerm);
        })
        .sort((a, b) => {
            switch (sortSelect.value) {
                case 'region-desc':
                    return b.region.localeCompare(a.region) || b.year - a.year;
                case 'year-desc':
                    return b.year - a.year || a.region.localeCompare(b.region);
                case 'year-asc':
                    return a.year - b.year || a.region.localeCompare(b.region);
                case 'value-desc':
                    return b.value - a.value || a.region.localeCompare(b.region);
                case 'value-asc':
                    return a.value - b.value || a.region.localeCompare(b.region);
                default:
                    return a.region.localeCompare(b.region) || b.year - a.year;
            }
        });
}

function renderStats(rows) {
    const regions = new Set(rows.map((row) => row.region));
    const years = rows.map((row) => row.year);
    const total = rows.reduce((sum, row) => sum + Number(row.value), 0);
    const average = rows.length ? total / rows.length : 0;

    statRecords.textContent = rows.length.toLocaleString();
    statRegions.textContent = regions.size.toLocaleString();
    statLatestYear.textContent = years.length ? Math.max(...years) : '-';
    statAverage.textContent = rows.length ? average.toFixed(1) : '-';
}

function renderView() {
    const rows = getVisibleRows();
    renderTable(rows);
    tableStatus.textContent = `${rows.length.toLocaleString()} of ${allRows.length.toLocaleString()} records shown`;
    exportBtn.disabled = rows.length === 0;
}

function renderTable(rows) {
    dataTbody.innerHTML = '';

    if (rows.length === 0) {
        noData.classList.remove('hidden');
        return;
    }

    noData.classList.add('hidden');

    rows.forEach((row) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${escapeHtml(row.region)}</td>
            <td>${row.year}</td>
            <td><span class="value-pill">${Number(row.value).toFixed(1)}</span></td>
            <td class="actions-cell">
                <button class="btn-edit" onclick="editRow('${escapeAttr(row.region)}', ${row.year}, ${row.value})">Edit</button>
                <button class="btn-delete" onclick="deleteRow('${escapeAttr(row.region)}', ${row.year})">Delete</button>
            </td>
        `;
        dataTbody.appendChild(tr);
    });
}

dataForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const region = regionInput.value.trim();
    const year = parseInt(yearInput.value, 10);
    const value = parseFloat(valueInput.value);

    if (!region || Number.isNaN(year) || Number.isNaN(value)) {
        showImportStatus('Please enter a valid region, year, and ratio value.', true);
        return;
    }

    submitBtn.disabled = true;

    try {
        if (isEditing) {
            const origRegion = editOriginalRegion.value;
            const origYear = parseInt(editOriginalYear.value, 10);

            if (origRegion !== region || origYear !== year) {
                await fetchJson(`${API_URL}/${encodeURIComponent(origRegion)}/${origYear}`, { method: 'DELETE' });
                await saveDataPoint(region, year, value);
            } else {
                await fetchJson(`${API_URL}/${encodeURIComponent(region)}/${year}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ value }),
                });
            }
        } else {
            await saveDataPoint(region, year, value);
        }

        showImportStatus(isEditing ? 'Data point updated.' : 'Data point added.', false);
        resetForm();
        await loadDashboard();
    } catch (err) {
        showImportStatus(err.message, true);
    } finally {
        submitBtn.disabled = false;
    }
});

function saveDataPoint(region, year, value) {
    return fetchJson(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ region, year, value }),
    });
}

function editRow(region, year, value) {
    isEditing = true;
    formTitle.textContent = 'Edit Data Point';
    submitBtn.textContent = 'Update';
    cancelBtn.classList.remove('hidden');

    editOriginalRegion.value = region;
    editOriginalYear.value = year;
    regionInput.value = region;
    yearInput.value = year;
    valueInput.value = value;
    regionInput.focus();
}

async function deleteRow(region, year) {
    if (!confirm(`Delete ${region} (${year})?`)) return;

    try {
        await fetchJson(`${API_URL}/${encodeURIComponent(region)}/${year}`, { method: 'DELETE' });
        showImportStatus('Data point deleted.', false);
        await loadDashboard();
    } catch (err) {
        showImportStatus(err.message, true);
    }
}

function resetForm() {
    dataForm.reset();
    editOriginalRegion.value = '';
    editOriginalYear.value = '';
    isEditing = false;
    formTitle.textContent = 'Add Data Point';
    submitBtn.textContent = 'Add';
    cancelBtn.classList.add('hidden');
}

function exportVisibleRows() {
    const rows = getVisibleRows();
    if (rows.length === 0) return;

    const header = ['Region', 'Year', 'Value'];
    const body = rows.map((row) => [row.region, row.year, Number(row.value).toFixed(1)]);
    const csv = [header, ...body]
        .map((cols) => cols.map(formatCsvValue).join(','))
        .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'student_teacher_ratio_export.csv';
    link.click();
    URL.revokeObjectURL(url);
}

function formatCsvValue(value) {
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function escapeAttr(text) {
    return text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"');
}

loadDashboard();
