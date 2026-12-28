const router = require('express').Router();
const path = require('node:path');
const Complaint = require('../models/Complaint');
const { requireAuth, complaintScope } = require('../middleware/auth');
const { cleanPhoto } = require('../services/photos');

router.get('/:name', requireAuth, async (req, res, next) => {
  const { name } = req.params;
  if (!/^[\w-]+\.(png|jpe?g|webp)$/i.test(name)) return res.sendStatus(404);
  const url = '/uploads/' + name;
  try {
    const allowed = await Complaint.exists({
      ...complaintScope(req.user),
      $or: [{ imageUrl: url }, { resolutionPhoto: url }],
    });
    if (!allowed) return res.sendStatus(404);
    // Older files can still contain location metadata.
    const photo = await cleanPhoto(path.join(__dirname, '../../uploads', name)).catch(() => null);
    if (!photo) return res.sendStatus(404);
    res.type(photo.ext).send(photo.data);
  } catch (error) { next(error); }
});

module.exports = router;
