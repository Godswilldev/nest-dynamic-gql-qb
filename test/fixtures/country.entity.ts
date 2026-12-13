import { Column, Entity, OneToMany, PrimaryGeneratedColumn, type Relation } from "typeorm";
import { Environment } from "./environment.entity";

@Entity({ name: "countries" })
export class Country {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: "varchar", length: 2 })
  code!: string;

  @Column({ type: "varchar", length: 100 })
  name!: string;

  @OneToMany(() => Environment, (environment) => environment.country)
  environments!: Relation<Environment[]>;
}
