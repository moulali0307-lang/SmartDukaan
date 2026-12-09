import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize, type AuthenticatedRequest } from "../middleware/auth.middleware.js";
const router = Router();
router.use(authenticate, authorize("OWNER"));
router.get("/overview", async (req: AuthenticatedRequest, res) => {
  res.set("Cache-Control", "no-store");
  const storeId = req.auth!.storeId;
  const store = await prisma.store.findUnique({where:{id:storeId},select:{id:true,name:true,currency:true,status:true,organizationId:true}});
  if (!store) return res.status(404).json({success:false,message:"Store unavailable"});
  const org = await prisma.businessOrganization.findUnique({where:{primaryStoreId:storeId},select:{id:true,name:true,shops:{where:{status:"ACTIVE",currency:store.currency},select:{id:true,name:true,status:true}}}});
  const shops = org ? [{id:store.id,name:store.name,status:store.status}, ...org.shops.filter(s=>s.id!==store.id)] : [{id:store.id,name:store.name,status:store.status}];
  const sub = await prisma.subscription.findUnique({where:{storeId},select:{shopLimit:true,userLimit:true,status:true}});
  const ids = shops.map(s=>s.id);
  const [sales, users] = await Promise.all([
    prisma.sale.aggregate({where:{storeId:{in:ids},status:"COMPLETED"},_sum:{totalAmount:true},_count:{id:true}}),
    prisma.user.count({where:{storeId:{in:ids},isActive:true}})
  ]);
  return res.json({success:true,data:{name:org?.name??store.name,initialized:!!org,currency:store.currency,shops,shopLimit:sub?.shopLimit??0,userLimit:sub?.userLimit??0,activeUsers:users,grossSales:sales._sum.totalAmount?.toString()??"0",orders:sales._count.id}});
});
router.post("/initialize", async (req: AuthenticatedRequest, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const result = await prisma.$transaction(async tx => {
      const store = await tx.store.findUnique({where:{id:req.auth!.storeId}});
      if (!store || store.status !== "ACTIVE") return null;
      const existing = await tx.businessOrganization.findUnique({where:{primaryStoreId:store.id}});
      if (store.organizationId && store.organizationId !== existing?.id) return null;
      const org = existing ?? await tx.businessOrganization.create({data:{name:store.name,primaryStoreId:store.id}});
      if (!store.organizationId) await tx.store.update({where:{id:store.id},data:{organizationId:org.id}});
      return {id:org.id,name:org.name};
    }, {isolationLevel:"Serializable"});
    if (!result) return res.status(409).json({success:false,message:"Organization unavailable"});
    return res.json({success:true,data:result});
  } catch {
    return res.status(409).json({success:false,message:"Initialization failed. Refresh and retry."});
  }
});
export default router;