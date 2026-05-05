const express = require('express');
const router = express.Router();
const {
    importDataset,
    clearDataset,
    getRegions,
    getByRegion,
    getOne,
    createOne,
    updateOne,
    deleteOne,
} = require('../controllers/educationController');

// GET /api/student-teacher-ratio - API info
router.get('/', (req, res) => {
    res.json({
        message: 'Student-Teacher Ratio API',
        fields: ['region', 'year', 'value'],
        endpoints: {
            regions: '/api/student-teacher-ratio/regions',
            import: 'POST /api/student-teacher-ratio/import',
            clear: 'DELETE /api/student-teacher-ratio/records',
            byRegion: '/api/student-teacher-ratio/:region',
            onePoint: '/api/student-teacher-ratio/:region/:year',
        },
    });
});

// POST /api/student-teacher-ratio/import - bulk import CSV
router.post('/import', importDataset);

// DELETE /api/student-teacher-ratio/records - clear all imported records
router.delete('/records', clearDataset);

// GET /api/student-teacher-ratio/regions - list all distinct regions
router.get('/regions', getRegions);

// POST /api/student-teacher-ratio - create a single data point
router.post('/', createOne);

// GET /api/student-teacher-ratio/:region - all years for a region
router.get('/:region', getByRegion);

// GET /api/student-teacher-ratio/:region/:year - single data point
router.get('/:region/:year', getOne);

// PUT /api/student-teacher-ratio/:region/:year - update
router.put('/:region/:year', updateOne);

// DELETE /api/student-teacher-ratio/:region/:year - delete
router.delete('/:region/:year', deleteOne);

module.exports = router;
