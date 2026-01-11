import express, { Response, Request } from "express";
const router = express.Router();
import { pool as client } from "../../config/database";
import { kafka } from "../../config/kafka";

const { transactionLogger } = require("../../config/winston");
const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const stripePublicKey = process.env.STRIPE_PUBLIC_KEY;
const stripe = require("stripe")(stripeSecretKey);

//stripe Payment
router.post("/purchase", async (req: Request, res: Response) => {
  const items = req.body.items;
  const userid = req.session.userid;
  //check Biling Address Exists or Not
  const query = "SELECT id FROM user_address WHERE userid = $1";
  const checkAddress = await client.query(query, [userid]);
  if (checkAddress.rowCount === 0)
    return res.status(200).json({ message: "Please Add Billing Details" });
  try {
    const total = 0;
    const failed: [] = [];
    const success: [] = [];
    const Order = await finditem(items, total, failed, success);
    const totalAmount = Order.amount;
    const failedOrders = Order.failed;
    const succeeded = Order.success;

    console.log(
      "Orders  Failed  :" +
        Order.failed +
        ":  Amount  :" +
        totalAmount +
        ":  Orders succeed  :" +
        succeeded
    );

    //Create Charge In Stripe
    const createCharge = await stripe.charges.create({
      shipping: {
        name: "Jenny Rosen",
        address: {
          line1: "510 Townsend St",
          postal_code: "98140",
          city: "San Francisco",
          state: "CA",
          country: "US",
        },
      },
      amount: Order.amount,
      source: req.body.stripeTokenId,
      currency: "usd",
      description: "test Shopping Cart",
    });

    const producer = kafka.producer();
    await producer.connect();

    const sentorder = await producer.send({
      topic: "orders",
      messages: [
        {
          key: req.session.userid,
          value: JSON.stringify({
            order_id: createCharge.id,
            customer_id: userid,
            amount: totalAmount,
            billing_address_id: checkAddress.rows?.[0].id,
            order_status: createCharge.status,
            payment_type: createCharge.payment_method,
            succeeded,
          }),
        },
      ],
    });

    if (createCharge.status === "succeeded") {
      // console.log(createCharge);
      res.status(200).json({
        message: "Successfully purchased items",
        failed: failedOrders,
      });
      const updateQuantity = await decreaseQuantity(succeeded);
    } else {
      // console.log(createCharge);
      return res.status(400).json({
        message: "Please try again later for payment",
        failed: failedOrders,
      });
    }
  } catch (err: any) {
    transactionLogger.error(
      `userid:${req.session.userid},ip:${req.ip},Err:${err}`
    );
    console.log(err);
    return res.status(400).json({
      message: "Please try again later for payment",
    });
  }
});

const decreaseQuantity = async (items: any) => {
  if (!items || items.length === 0) {
    return;
  }

  try {
    await client.query("BEGIN");

    // Build parameterized batch update using unnest for safe bulk operations
    const pids: string[] = [];
    const quantities: number[] = [];
    items.forEach((item: any) => {
      pids.push(item.pid);
      quantities.push(item.quantity);
    });

    const batchUpdateQuery = `
      UPDATE inventory AS inv
      SET quantity = inv.quantity - updates.qty
      FROM (SELECT unnest($1::text[]) AS pid, unnest($2::int[]) AS qty) AS updates
      WHERE inv.id = updates.pid
    `;

    await client.query(batchUpdateQuery, [pids, quantities]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.log(err);
    return err;
  }
};

const finditem = async (items: any, total: any, success: any, failed: any) => {
  if (!items || items.length === 0) {
    return { amount: 0, success: [], failed: [] };
  }

  const productIds = items.map((item: any) => item.pid);

  // Batch fetch all prices and inventory in single queries
  const pricesQuery = "SELECT pid, price FROM products WHERE pid = ANY($1)";
  const inventoryQuery = "SELECT id, quantity FROM inventory WHERE id = ANY($1)";

  const [pricesResult, inventoryResult] = await Promise.all([
    client.query(pricesQuery, [productIds]),
    client.query(inventoryQuery, [productIds])
  ]);

  // Build lookup maps for O(1) access
  const priceMap = new Map<string, number>(pricesResult.rows.map((row: any) => [row.pid, parseFloat(row.price)]));
  const inventoryMap = new Map<string, number>(inventoryResult.rows.map((row: any) => [row.id, row.quantity]));

  for (const item of items) {
    const id = item.pid;
    const quantity = item.quantity;
    const initialQuantity = inventoryMap.get(id) || 0;

    if (quantity > initialQuantity) {
      failed.push([id]);
    } else {
      const price = priceMap.get(id) || 0;
      total = total + price * quantity;
      success.push({ pid: id, quantity: quantity });
    }
  }

  console.log("map total :" + total);
  const finale = total.toFixed(2).toString().replace(".", "");
  const totalPrice = parseInt(finale);
  console.log(totalPrice);
  return { amount: totalPrice, success: success, failed: [failed] };
};
export { router as stripe };
