const router = require('express').Router();
const User = require('../models/User');
const { requireAuth, allow } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const community = require('../controllers/community');
const submission = require('../controllers/submission');
const queries = require('../controllers/queries');
const repairs = require('../controllers/repairs');

router.use(requireAuth);
router.param('id', (_req, res, next, id) => {
  if (!User.db.base.isObjectIdOrHexString(id))
    return res.status(400).json({ message: 'Complaint not found.' });
  next();
});

router.get('/my-summary', allow('citizen'), queries.mySummary);
router.get('/community', allow('citizen'), community.list);
router.get('/nearby', allow('citizen'), community.nearby);
router.post('/nearby', allow('citizen'), community.nearby);
router.put('/:id/follow', allow('citizen'), community.follow);
router.delete('/:id/follow', allow('citizen'), community.follow);
router.post('/:id/support', allow('citizen'), community.support);
router.post('/:id/feedback', allow('citizen'), (req, res, next) => repairs.feedback(req, res).catch(next));

router.post('/suggest-category', allow('citizen'), submission.suggestCategory);
router.post('/verify-image', allow('citizen'), upload.single('image'), submission.verifyImage);
router.post('/', allow('citizen'), upload.single('image'), submission.create);
router.get('/', queries.list);
router.patch('/staff/:id/jurisdiction', allow('admin'), queries.setJurisdiction);
router.get('/staff', allow('admin'), queries.staff);
router.get('/stats', allow('admin', 'staff'), queries.stats);
router.patch('/:id', allow('admin', 'staff'), upload.single('proof'), repairs.update);
router.get('/:id', queries.detail);

module.exports = router;
