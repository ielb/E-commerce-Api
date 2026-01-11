import { Request, Response, NextFunction } from "express";
import {pool as client} from "../config/database"

// Helper function to get user role with session caching
async function getUserRole(req: Request): Promise<string | null> {
  const userid = req.session.userid;

  // Return cached role if available
  if (req.session.user_role) {
    return req.session.user_role;
  }

  const query = "SELECT user_role FROM users WHERE userid = $1";
  const result = await client.query(query, [userid]);

  if (result.rowCount === 0) {
    return null;
  }

  // Cache the role in session
  req.session.user_role = result.rows[0].user_role;
  return result.rows[0].user_role;
}

export async function Adminvalidate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const sess = req.session.newsession;
  if (!sess) {
    return next({
      status: 403,
      message: "You Stepped In The Wrong Path",
    });
  }

  const role = await getUserRole(req);
  if (!role) {
    return next({
      status: 403,
      message: "You Stepped In The Wrong Path",
    });
  }
  if (role === "ADMIN") {
    return next();
  }
  return next({
    status: 403,
    message: "You Stepped In The Wrong Path",
  });
}
export async function Managervalidate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const sess = req.session.newsession;
  if (!sess) {
    return next({
      status: 403,
      message: "You Stepped In The Wrong Path",
    });
  }

  const role = await getUserRole(req);
  if (!role) {
    return next({
      status: 403,
      message: "You Stepped In The Wrong Path",
    });
  }
  if (role === "ADMIN" || role === "MANAGER") {
    return next();
  }
  return next({
    status: 403,
    message: "You Stepped In The Wrong Path",
  });
}

export async function Usersvalidate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!req.session.newsession) {
    return next({
      status: 401,
      message: "Please Login To Use This Feature",
    });
  }

  const role = await getUserRole(req);
  if (!role) {
    return next({
      status: 401,
      message: "Please Login To Use This Feature",
    });
  }
  // All valid roles can access user features
  if (role === "ADMIN" || role === "USER" || role === "MANAGER" || role === "SHIPPER") {
    return next();
  }
  return next({
    status: 401,
    message: "Please Login To Use This Feature",
  });
}

export async function Shippervalidate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const sess = req.session.newsession;
  if (!sess) {
    return next({
      status: 403,
      message: "You Stepped In The Wrong Path",
    });
  }

  const role = await getUserRole(req);
  if (!role) {
    return next({
      status: 403,
      message: "You Stepped In The Wrong Path",
    });
  }
  if (role === "ADMIN" || role === "MANAGER" || role === "SHIPPER") {
    return next();
  }
  return next({
    status: 403,
    message: "You Stepped In The Wrong Path",
  });
}

export function isLoggedIn(req: Request) {
  if (req.session.newsession) return true;
  else return false;
}

export function logout(req: Request, res: Response) {
  // destroy user session
  req.session.destroy((err) => {
    // if err, then return to Home page
    if (err) return res.redirect("/");

    // clear out cookies
    res.clearCookie("SESSION");

    // return to Login page
    return res.redirect("/api/err/sessiontimout");
  });
}

export async function active(req: Request, res: Response, next: NextFunction) {
  // check if user isloggedIn
  if (isLoggedIn(req) === true) {
    // get time stamp NOW
    const now = Date.now();
    const twentyfive: number = 3600000 * 60 * 10;
    //console.log("this one ", Date.now() - 3600000 * 60 * 10);
    // get time stamp BEFORE (the one created once the user loggedIn)
    const createdAt = req.session.createdAt;

    // check if user already exceed (active/non-active) time in the system
    if (now > createdAt + twentyfive) {
      return await logout(req, res);
    }
  }
  return next();
}
