import { AppError, BadRequestError } from "../middleware/errorHandler.js";

export type IndianPincodeOffice = {
  Name?: string;
  District?: string;
  State?: string;
  Block?: string;
};

type PostalLookup = {
  Status: string;
  PostOffice?: IndianPincodeOffice[];
};

export async function getIndianPincodeOffices(
  pincode: string,
): Promise<IndianPincodeOffice[]> {
  if (!/^\d{6}$/.test(pincode)) {
    throw new BadRequestError("Enter a valid 6-digit Indian pincode");
  }

  let response: Response;
  try {
    response = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, {
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new AppError("Pincode lookup service is temporarily unavailable", 502);
  }
  if (!response.ok) {
    throw new AppError("Pincode lookup service is temporarily unavailable", 502);
  }

  let results: PostalLookup[];
  try {
    results = (await response.json()) as PostalLookup[];
  } catch {
    throw new AppError("Pincode lookup service returned an invalid response", 502);
  }

  const result = results[0];
  if (result?.Status !== "Success" || !result.PostOffice?.length) {
    throw new BadRequestError("Enter a valid Indian pincode");
  }
  return result.PostOffice;
}
