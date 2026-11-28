import { Router } from 'express';
import { userController } from '../controllers/user.controller';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { enforceSeatLimit } from '../middleware/requireFeature';
import { validate } from '../middleware/validate';
import { inviteUserSchema, updateUserSchema, updateProfileSchema } from '../validators/user.validator';

const router = Router();
router.use(authenticate);

router.get('/', authorize('users:read'), userController.listStaff);
router.get('/:id', authorize('users:read'), userController.getById);
router.post('/invite', authorize('users:write'), enforceSeatLimit, validate(inviteUserSchema), userController.invite);
router.put('/profile', validate(updateProfileSchema), userController.updateProfile);
router.put(
  '/:id',
  authorize('users:write'),
  validate(updateUserSchema),
  // Reactivating someone takes a seat, just like inviting them.
  (req, res, next) => (req.body.isActive === true ? enforceSeatLimit(req, res, next) : next()),
  userController.update
);
router.patch('/:id/deactivate', authorize('users:delete'), userController.deactivate);

export default router;
