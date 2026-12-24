import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Router } from "express";
import { PrismaClient } from "@prisma/client";
import { checkAuth } from "./middleware";
const prisma = new PrismaClient();

const router = Router();

const tokenCookieOptions = {
  secure: true,
  sameSite: "none" as const,
  partitioned: true
};

router.get("/cookies/", async (req: any, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.json(req.cookies);
});

router.get("/me/", checkAuth, async (req: any, res) => {
  res.setHeader('Content-Type', 'application/json');
  const tokenContent = jwt.decode(req.cookies.token);
  if (tokenContent != null && typeof tokenContent == "object" && "username" in tokenContent) {
    const user = await prisma.user.findUnique({ where: { username: tokenContent.username } });
    res.json(JSON.stringify(`You (${req.username} - ${req.userId}) have access! Your cookies: ${JSON.stringify(req.cookies)}\nYour data: ${JSON.stringify(user)}`));
  } else {
    res.status(401).json("Unauthorized");
  }
});

router.post("/logout/", (req, res) => {
  res.clearCookie("token", tokenCookieOptions);
  res.json("Your cookie has been removed!");
});

router.post("/login/", async (req, res) => {
  if (!req.body.username || !req.body.password) {
    res.status(400).json("Username and password are required");
    return;
  }
  const user = await prisma.user.findUnique({ where: { username: req.body.username } });
  if (!user) {
    res.status(401).json("User not found");
    return;
  }
  bcrypt.compare(req.body.password, user.password, function (err, result) {
    if (err) {
      res.status(500).json("Error while trying to log in");
      return;
    }

    if (!result) {
      res.status(401).json("Incorrect password");
      return;
    }

    jwt.sign({ username: user.username, userId: user.id }, process.env.JWT_SECRET!, { expiresIn: "24h" }, (err, token) => {
      // console.log(err);
      // console.log(token);
      if (err) {
        res.status(500).json("Error while trying to log in");
        return;
      }
      res.cookie("token", token, {
        ...tokenCookieOptions,
        maxAge: 1000 * 60 * 60 * 24, // 1 day
        httpOnly: process.env.NODE_ENV !== "development",
      });
      res.json("You were given a cookie!");
    });
  });
});

router.post("/register/", async (req, res) => {
  if (!req.body.username || !req.body.password) {
    res.status(400).json("Username and password are required");
    return;
  }
  if (await prisma.user.findUnique({ where: { username: req.body.username } })) {
    res.status(400).json("Username already in use");
    return;
  }

  bcrypt.genSalt(parseInt(process.env.SALT_ROUNDS ?? "10"), function (err, salt) {
    if (err) {
      res.status(500).json("Error while trying to register");
      return;
    }
    bcrypt.hash(req.body.password, salt, async function (err, hash) {
      if (err) {
        res.status(500).json("Error while trying to register");
        return;
      }
      await prisma.user.create({
        data: {
          username: req.body.username,
          password: hash,
        },
      });
      const user = await prisma.user.findUnique({ where: { username: req.body.username } });
      console.log("New user's id: ", user?.id);
    });
  });
  res.status(201).json("Account created");
});

export default router;
