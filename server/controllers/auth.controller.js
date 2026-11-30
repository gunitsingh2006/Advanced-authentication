import { User } from '../models/user.model.js'
import bycrypt from 'bcryptjs';
import crypto from 'crypto';
import { generateTokenAndSetCookie } from '../utils/generateTokenAndSetCookie.js';
import { sendVerificationEmail } from '../mailtrap/emails.js';
import { log } from 'console';

export const signup = async (req, res) => {
    const { email, password, name} = req.body;
    try {
        if(!email || !password || !name){
            throw new Error("Please provide all required fields")
        }
        const alreadyExists = await User.findOne({email});
        if(alreadyExists) return res.status(400).json({success: false ,message: "User already exists"})

        const hashedPassword = await bycrypt.hash(password, 10);
        const verificationToken = Math.floor(100000 + Math.random() * 900000).toString();

        const user = new User({
            email,
            password: hashedPassword,
            name,
            verificationToken,
            verificationTokenExpires: Date.now() + 24*60*60*1000 // 24 hr
        })

        await user.save();

        // jwt
        generateTokenAndSetCookie(res, user._id);  

        //send verification email
        await sendVerificationEmail(user.email, user.verificationToken);
        
        res.status(201).json({success: true, message: "User created successfully", user:{...user._doc, password: undefined,}});
        
    } catch (error) {
        res.status(500).json({success: false, message: error.message})
    }    
}
export const login = async (req, res) => {
    const {email, password} = req.body;
    try {
        const user = await User.findOne({email});
        if(!user) return res.status(404).json({success: false, message: "User not found"});
        const isPasswordValid = await bycrypt.compare(password, user.password);
        if(!isPasswordValid) return res.status(401).json({success: false, message: "Invalid password"});

        generateTokenAndSetCookie(res, user._id);
        user.lastlogin = new Date();
        await user.save();

        res.status(200).json({success: true, message: "Logged in successfully", user:{...user._doc, password: undefined}})
    } catch (error) {
        res.status(500).json({success: false, message: error.message})
    }
}
export const logout = async (req, res) => {
    res.clearCookie("token");
    res.status(200).json({success: true, message: "Logged out successfully"});   
}

export const verifyEmail = async (req, res) => {
	const { code } = req.body;
	try {
		const user = await User.findOne({
			verificationToken: code,
			verificationTokenExpiresAt: { $gt: Date.now() },
		});

		if (!user) {
			return res.status(400).json({ success: false, message: "Invalid or expired verification code" });
		}

		user.isVerified = true;
		user.verificationToken = undefined;
		user.verificationTokenExpiresAt = undefined;
		await user.save();

		await sendWelcomeEmail(user.email, user.name);

		res.status(200).json({
			success: true,
			message: "Email verified successfully",
			user: {
				...user._doc,
				password: undefined,
			},
		});
	} catch (error) {
		console.log("error in verifyEmail ", error);
		res.status(500).json({ success: false, message: "Server error" });
	}
};

export const forgotPassword = async (req, res) => {
    const { email } = req.body;
    try {
        const user =await User.findOne({email});
        if(!user) return res.status(404).json({success: false, message: "User not found"});

        
        const resetToken = crypto.randomBytes(20).toString('hex');
        const resetTokenExpAt = Date.now() + 1*60*60*1000; // only link valid for 1hr
        user.resetPasswordToken = resetToken;
        user.resetPasswordExpire = resetTokenExpAt;
        
        await user.save();

        //send email
        await sendPasswordResetEmail(user.email, `${process.env.CLIENT_URL}/reset-password/${resetToken}`)

        res.status(200).json({success:true, message:"Password reset link is sent to your email id"});
    } catch (error) {
        console.log("Error in password reset:", error);
        
        res.status(500).json({success: false, message: error.message})
    }
}

export const requestPasswordReset = async(req,res)=>{
    try {
        const { token } = req.params;
        const { password } = req.body;
        const user = await User.findOne({
            resetPasswordToken: token,
            resetPasswordTokenExpiresAt: { $gt: Date.now() },
        });
    } catch (error) {
        res.status(500).json({success: false, message: error.message})
    }
}