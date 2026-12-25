export type TStatus = "In Office" | "Out of office" | "Working from home";

export type TEmployee = {
  id: number;
  firstName: string;
  lastName: string;
  age: number;
  salary: number;
  city: string;
  status: TStatus;
  createdAt: Date;
};
